// The Kaona Create (/visuals) studio's renderer: WebGL2, no React, no DOM —
// the same code draws the preview on the page and the export in a worker
// (export.worker.js, on an OffscreenCanvas).
//
// One frame:
//   1. the layers, bottom to top, each blended onto what is below it
//      (layer shader, ping-pong between two textures), modulated by its NLE
//      timeline envelope (timelineStart, timelineEnd, fadeInSec, fadeOutSec,
//      crossfades). A layer that some effects are limited to (effect.layers,
//      a list of layer ids) is first drawn alone into a pair of its own, with
//      in alpha how much of the frame it covers, run through those effects,
//      then blended;
//   2. the effects for the whole picture (no effect.layers), in the order of
//      the list, each reading the result so far (and, for trails, its own
//      previous output; for the blurs, bloom and halation, a blurred copy
//      made just before it), modulated by its temporal envelope and optional
//      real-time audio reactivity (Sub / Bass / Mids / Highs / RMS);
//   3. the result drawn onto the canvas.
// Working textures are half-float when the GPU can render to them: trails
// fading over hundreds of frames band visibly in 8 bits. Their edges mirror,
// so an effect that reads past the frame finds image rather than a smear.
//
// Time comes in from outside (render(t)), always within [0, loop): the same
// t gives the same frame, which is what lets the export render frame by
// frame and come back exactly to its start.

import { EFFECT_BY_TYPE, effectivePeriod, paramsForStep, splitParams } from './effects';
import { runCreateFilmEffect } from '../../../../src/render/film/film-create.js';
import {
    computeEchoGhostState,
    getGeneratorModeIndex,
    getTrackMatteModeIndex,
    getTransitionTypeIndex,
    hasKeyframes,
    hasLayerTimelineEdits,
    integrateLayerSpeed,
    isVisualLayerRendered,
    layerTemporalState,
    quantizeLayerTime,
    resolveEffectAtTime,
    resolveLayerAtTime,
} from './timeline';
import { CANONICAL_LUT_SIZE, base64ToUint8 } from './lutParser';
import { projectLayerWithCamera25D, resolveCameraAtTime } from './camera25d';
import { renderLyricsCanvas } from './lyricsEngine';
import { DETECTION_GRID, lumaFromRgba, renderDetectionCanvas } from './detectionEngine';
import { AUDIO_TEX_HEIGHT, AUDIO_TEX_WIDTH, getVisualizerModeIndex } from './visualizerEngine';
import { combineMatteCanvases, computeSubjectMatteCanvas } from './aiSegmentation';
import { renderRotoMaskCanvas } from './rotoMaskEngine';
import { createModel3DRenderer } from './model3dEngine';
import { computeDepthParallaxOffset, decodeDepthMapToRgba } from './depthParallaxEngine';

const VERT = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform sampler2D u_prev;
uniform sampler2D u_blur;
uniform sampler2D u_lut;
uniform float u_hasLut;
uniform vec2 u_res;
uniform float u_phase;
uniform float u_frame;
uniform float u_time;   // loop time, seconds
uniform float u_loop;   // loop length, seconds
uniform float u_mix;
uniform float u_audio;  // master audio RMS (0..1)
uniform vec4 u_audioBands; // sub, bass, mids, highs (0..1)
uniform float u_p0, u_p1, u_p2, u_p3, u_p4, u_p5, u_p6, u_p7;
uniform vec3 u_c0, u_c1, u_c2, u_c3;
float aspect() { return u_res.x / u_res.y; }
vec2 P(vec2 uv) { return (uv - 0.5) * vec2(aspect(), 1.0); }
vec2 UV(vec2 p) { return p / vec2(aspect(), 1.0) + 0.5; }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 screen(vec3 b, vec3 s) { return 1.0 - (1.0 - b) * (1.0 - s); }
vec3 sampleLut3D(sampler2D lutTex, vec3 col) {
  vec3 c = clamp(col, 0.0, 1.0);
  const float N = 16.0;
  float bPos = c.b * (N - 1.0);
  float b0 = floor(bPos);
  float b1 = min(N - 1.0, b0 + 1.0);
  float fb = bPos - b0;
  float u0 = (b0 * N + c.r * (N - 1.0) + 0.5) / (N * N);
  float u1 = (b1 * N + c.r * (N - 1.0) + 0.5) / (N * N);
  float v = (c.g * (N - 1.0) + 0.5) / N;
  return mix(texture(lutTex, vec2(u0, v)).rgb, texture(lutTex, vec2(u1, v)).rgb, fb);
}
vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
// Normal, screen, overlay, multiply, soft light, colour.
vec3 blendColor(vec3 b, vec3 s, int mode) {
  if (mode == 1) return screen(b, s);
  if (mode == 2) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
  if (mode == 3) return b * s;
  if (mode == 4) return mix(2.0 * b * s + b * b * (1.0 - 2.0 * s), sqrt(b) * (2.0 * s - 1.0) + 2.0 * b * (1.0 - s), step(0.5, s));
  if (mode == 5) return clamp(s + (luma(b) - luma(s)), 0.0, 1.0);
  return s;
}
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// A proper integer hash (PCG) of a cell and a number, in [0, 1): noise that
// changes from frame to frame without the drifting streaks the fract-based
// hash above shows when fed frame numbers.
uint pcgHash(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float ihash(vec2 p, float k) {
  uvec3 v = uvec3(ivec3(int(floor(p.x)) + 65536, int(floor(p.y)) + 65536, int(floor(k))));
  return float(pcgHash(v.x ^ pcgHash(v.y ^ pcgHash(v.z)))) / 4294967295.0;
}
// A sharper read than texture() where a picture is enlarged or shifted by
// a fraction of a pixel: Catmull-Rom, its 16 weights folded into 9 bilinear
// taps. The layers are placed with it, and the effects that move the image
// read with it, so that stacking them no longer softens the picture a
// little more each time. Level 0 always (the coordinates go through floor:
// left to themselves, the derivatives would pick a blurred mipmap).
vec4 sharpTex(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(t, 0));
  vec2 sp = uv * size;
  vec2 p1 = floor(sp - 0.5) + 0.5;
  vec2 f = sp - p1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 a = (p1 - 1.0) / size;
  vec2 b = (p1 + w2 / w12) / size;
  vec2 c = (p1 + 2.0) / size;
  vec4 r = textureLod(t, vec2(a.x, a.y), 0.0) * w0.x * w0.y
         + textureLod(t, vec2(b.x, a.y), 0.0) * w12.x * w0.y
         + textureLod(t, vec2(c.x, a.y), 0.0) * w3.x * w0.y
         + textureLod(t, vec2(a.x, b.y), 0.0) * w0.x * w12.y
         + textureLod(t, vec2(b.x, b.y), 0.0) * w12.x * w12.y
         + textureLod(t, vec2(c.x, b.y), 0.0) * w3.x * w12.y
         + textureLod(t, vec2(a.x, c.y), 0.0) * w0.x * w3.y
         + textureLod(t, vec2(b.x, c.y), 0.0) * w12.x * w3.y
         + textureLod(t, vec2(c.x, c.y), 0.0) * w3.x * w3.y;
  return vec4(max(r.rgb, 0.0), clamp(r.a, 0.0, 1.0));
}
`;

// Every effect is laid over what came before by its Mix. Alpha (see the
// top of effects.js): 0 as the effect returns it, 1 kept, 2 raised by the
// light the effect added, 3 opaque (the whole picture).
const EFFECT_MAIN = `
uniform int u_alphaMode;
void main() {
  vec4 dry = texture(u_tex, v_uv);
  vec4 wet = effect(v_uv);
  if (u_alphaMode == 1) wet.a = dry.a;
  else if (u_alphaMode == 2) {
    vec3 added = max(wet.rgb - dry.rgb, 0.0);
    wet.a = max(dry.a, max(added.r, max(added.g, added.b)));
  } else if (u_alphaMode == 3) {
    dry.a = 1.0;
    wet.a = 1.0;
  }
  outColor = mix(dry, wet, u_mix);
}`;

// One layer onto what is below it. Kind 0: a picture (video frame, image,
// title canvas) placed in the frame; kind 1: a generated gradient; kind 2:
// a pure solid colour. Pictures are uploaded as they come, top row first,
// hence the flip when sampling.
// Mode 0 draws the layer onto u_tex; mode 1 draws it alone, for its own
// effects: the picture everywhere (mirrored past its edges, key ignored), and
// in alpha how much of it shows; mode 2 blends such a prepared layer (u_src,
// already in place) onto u_tex.
const LAYER_FRAG = `${COMMON}
uniform sampler2D u_src;
uniform sampler2D u_src2;  // the same clip further on, for a cross-faded loop
uniform float u_xfade;     // how much of u_src2 shows
uniform int u_kind;
uniform int u_mode;
uniform float u_srcAspect;
uniform int u_fit;      // 0 cover, 1 contain
uniform int u_edge;     // 0 transparent, 1 mirror
uniform float u_scale, u_rotation, u_opacity;
uniform vec2 u_offset;
uniform int u_blend;
uniform vec3 u_g0, u_g1, u_g2;
uniform float u_solidAlpha;
uniform vec4 u_partParams; // x: mode, y: density, z: size, w: turbulence
uniform float u_partAudio;
uniform vec4 u_genParams;  // x: genMode (0..5), y: complexity, z: speed, w: audioReact
uniform sampler2D u_audioTex; // 256x2 RGBA8: row 0 = FFT spectrum, row 1 = stereo waveform
uniform vec4 u_visParams;  // x: visMode (0..5), y: thickness/scale, z: glow, w: hasArtwork
uniform float u_optFlow;   // 0..1 GPU bidirectional optical flow frame interpolation
uniform float u_keyOn, u_keyLow, u_keySoft, u_keyInv;
uniform float u_chromaOn;
uniform vec3 u_chromaCol;
uniform vec3 u_chromaParams; // x: similarity, y: smoothness, z: spillSuppression
uniform sampler2D u_matteTex;
uniform float u_hasMatte;
uniform vec4 u_crop;        // x: left, y: right, z: top, w: bottom (0..0.94)
uniform vec4 u_frameStyle;  // x: cornerRadius (0..0.5), y: edgeFeather (0..0.3), z: borderWidth (0..0.1), w: hasFraming (0|1)
uniform vec3 u_borderCol;
uniform vec4 u_shadowParams; // x: dropShadow (0..1), y: shadowBlur (0..0.15), z: offsetX, w: offsetY
uniform vec3 u_shadowCol;
uniform int u_keepAlpha;    // 1 when project.transparentBg is active, 0 otherwise
uniform sampler2D u_depthTex;
uniform vec4 u_depthParams; // x: strength, y: focusPlane, z: shiftX, w: shiftY

vec2 rgbToCbCr(vec3 c) {
  float Y = dot(c, vec3(0.299, 0.587, 0.114));
  return vec2((c.b - Y) * 0.564, (c.r - Y) * 0.713);
}

float visSpec(float u) {
  return texture(u_audioTex, vec2(clamp(u, 0.0, 1.0), 0.25)).r;
}
vec2 visWaveLR(float u) {
  return (texture(u_audioTex, vec2(clamp(u, 0.0, 1.0), 0.75)).rg - 0.5) * 2.0;
}

float genFbm(vec2 x) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(x);
    x = m * x * 2.02 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

vec2 voronoi2D(vec2 x, float ph) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 h = vec2(hash(n + g), hash(n + g + vec2(41.3, 19.7)));
      vec2 o = 0.5 + 0.42 * sin(ph + 6.2831853 * h);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return sqrt(vec2(f1, f2));
}

vec2 layerCurlField(vec2 p, float phase) {
  float eps = 0.05;
  vec2 cyc = vec2(cos(phase), sin(phase)) * 1.4;
  float n1 = vnoise(p + vec2(0.0, eps) + cyc);
  float n2 = vnoise(p - vec2(0.0, eps) + cyc);
  float n3 = vnoise(p + vec2(eps, 0.0) + cyc);
  float n4 = vnoise(p - vec2(eps, 0.0) + cyc);
  return vec2(n1 - n2, -(n3 - n4)) / (2.0 * eps);
}

// The W3C compositing formulas, in the order of BLEND_MODES.
float lumW(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 clipColor(vec3 c) {
  float l = lumW(c);
  float n = min(min(c.r, c.g), c.b);
  float x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5);
  return c;
}
vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lumW(c))); }
float satW(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  return mx > mn ? (c - mn) * s / (mx - mn) : vec3(0.0);
}
vec3 softLightD(vec3 b) { return mix(((16.0 * b - 12.0) * b + 4.0) * b, sqrt(b), step(0.25, b)); }
vec3 blendMode(vec3 b, vec3 s, int mode) {
  if (mode == 1) return min(b + s, 1.0);                                                     // add
  if (mode == 2) return screen(b, s);                                                        // screen
  if (mode == 3) return b * s;                                                               // multiply
  if (mode == 4) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));   // overlay
  if (mode == 5) return mix(b - (1.0 - 2.0 * s) * b * (1.0 - b), b + (2.0 * s - 1.0) * (softLightD(b) - b), step(0.5, s)); // soft light
  if (mode == 6) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, s));   // hard light
  if (mode == 7) return min(vec3(1.0), b / max(1.0 - s, 1e-4));                              // colour dodge
  if (mode == 8) return 1.0 - min(vec3(1.0), (1.0 - b) / max(s, 1e-4));                      // colour burn
  if (mode == 9) return max(b + s - 1.0, 0.0);                                               // linear burn
  if (mode == 10) return max(b - s, 0.0);                                                    // subtract
  if (mode == 11) return min(b / max(s, 1e-4), 1.0);                                         // divide
  if (mode == 12) return abs(b - s);                                                         // difference
  if (mode == 13) return b + s - 2.0 * b * s;                                                // exclusion
  if (mode == 14) return max(b, s);                                                          // lighten
  if (mode == 15) return min(b, s);                                                          // darken
  if (mode == 16) return setLum(setSat(s, satW(b)), lumW(b));                                // hue
  if (mode == 17) return setLum(setSat(b, satW(s)), lumW(b));                                // saturation
  if (mode == 18) return setLum(s, lumW(b));                                                 // colour
  if (mode == 19) return setLum(b, lumW(s));                                                 // luminosity
  return s;                                                                                  // normal
}

vec2 mirror(vec2 uv) { return 1.0 - abs(1.0 - mod(uv, 2.0)); }

void main() {
  vec4 base = texture(u_tex, v_uv);
  vec3 col;
  float cover;  // how much of the layer shows here, before its opacity
  if (u_mode == 2) {
    vec4 s = texture(u_src, v_uv);
    col = s.rgb;
    cover = clamp(s.a, 0.0, 1.0);
  } else {
    vec2 p = rot(-u_rotation) * (P(v_uv) - u_offset) / max(u_scale, 1e-3);
    vec2 frameUv = vec2(p.x / max(aspect(), 1e-3) + 0.5, 0.5 - p.y);
    vec2 boxSizeP = vec2(max(aspect(), 1e-3), 1.0);
    vec2 matteUv = clamp(frameUv, 0.0, 1.0);
    if (u_kind == 1) {
      float t = 0.5 + 0.5 * sin(dot(p, vec2(cos(u_phase), sin(u_phase))) * 3.0 + u_phase);
      float w = 0.5 + 0.5 * sin(length(p - 0.3 * vec2(cos(u_phase), sin(u_phase))) * 4.0 - u_phase);
      col = mix(mix(u_g0, u_g1, t), u_g2, w * 0.6);
      cover = 1.0;
    } else if (u_kind == 2) {
      col = u_g0;
      cover = clamp(u_solidAlpha, 0.0, 1.0);
    } else if (u_kind == 3) {
      // Generative GPU Particles, Bokeh, Fluid & Vector Field Layer
      int pMode = int(u_partParams.x + 0.5);
      float pDens = clamp(u_partParams.y, 0.1, 2.5);
      float pSize = clamp(u_partParams.z, 0.2, 3.0);
      float pTurb = clamp(u_partParams.w, 0.0, 2.5);
      float audioBoost = 1.0 + u_partAudio * (u_audioBands.y * 1.2 + u_audio * 0.8);
      vec2 flow = layerCurlField(p * (1.8 + pTurb), u_phase) * pTurb * 0.12 * audioBoost;
      vec3 accum = vec3(0.0);

      if (pMode == 0 || pMode == 1 || pMode == 4) {
        for (int k = 0; k < 4; k++) {
          float fk = float(k);
          float depth = 0.55 + fk * 0.45;
          float gridScale = (pMode == 1 ? 6.0 : pMode == 0 ? 14.0 : 18.0) * depth * pDens;
          vec2 drift = vec2(cos(u_phase + fk * 1.7), sin(u_phase * (pMode == 4 ? 1.0 : 0.5) + fk * 2.3)) * (0.35 / depth);
          if (pMode == 4) drift.y -= (u_phase / 6.2831853) * 2.0;
          vec2 q = (p + flow * (1.2 / depth) + drift) * gridScale;
          vec2 cell = floor(q);
          vec2 f = fract(q) - 0.5;
          float h1 = hash(cell + fk * 31.7);
          float h2 = hash(cell + fk * 73.1 + 9.2);
          if (h1 > clamp(0.75 - 0.28 * pDens, 0.12, 0.88)) {
            vec2 jitter = (vec2(h1, h2) - 0.5) * 0.62 + 0.14 * vec2(cos(u_phase + h1 * 6.283), sin(u_phase + h1 * 6.283));
            float d = length(f - jitter);
            float rad = (pMode == 1 ? 0.34 : 0.18) * pSize * (0.5 + 0.7 * h2) * sqrt(audioBoost);
            float pt = 0.0;
            if (pMode == 1) {
              float disc = 1.0 - smoothstep(rad * 0.75, rad, d);
              float rim = smoothstep(rad * 0.55, rad * 0.88, d) * disc;
              pt = (disc * 0.55 + rim * 0.75) * (0.45 + 0.55 * sin(u_phase + h1 * 12.0));
            } else if (pMode == 0) {
              pt = (exp(-d * d / max(1e-4, rad * rad * 0.18)) + (1.0 - smoothstep(0.0, rad, d)) * 0.35) * (0.5 + 0.5 * cos(u_phase + h2 * 9.0));
            } else {
              pt = pow(max(0.0, 1.0 - d / max(1e-3, rad)), 2.4) * (0.6 + 0.6 * sin(u_phase * 2.0 + h1 * 15.0));
            }
            vec3 cMix = mix(u_g0, u_g1, fract(h1 * 3.7 + fk * 0.25));
            accum += cMix * pt * (1.15 / depth);
          }
        }
      } else if (pMode == 2) {
        vec2 q = p * (2.2 * pDens) + flow * 2.4;
        float f = 0.0, amp = 0.55;
        vec2 shift = vec2(cos(u_phase), sin(u_phase)) * 0.8;
        for (int i = 0; i < 4; i++) {
          f += amp * vnoise(q + shift);
          q = rot(0.65) * q * 2.02 + flow * 1.5;
          amp *= 0.5;
        }
        float smoke = smoothstep(0.25, 0.82, f * pSize) * audioBoost;
        accum = mix(u_g0, u_g1, clamp(f * 1.2, 0.0, 1.0)) * smoke;
      } else if (pMode == 5) {
        // 5: Eco-GPU Constellations (Plexus) + Warm Bokeh Dust (2 depth planes, O(1) 2x2 neighborhood)
        for (int pl = 0; pl < 2; pl++) {
          float fpl = float(pl);
          float depth = 0.68 + fpl * 0.52;
          float gScale = (4.6 * pDens) * depth;
          vec2 drift = vec2(cos(u_phase * 0.5 + fpl * 1.9), sin(u_phase * 0.5 + fpl * 2.7)) * (0.20 * (0.4 + pTurb * 0.5) / depth);
          vec2 q = (p + flow * (0.5 / depth) + drift) * gScale;
          vec2 bCell = floor(q - 0.5);
          float seed = fpl * 47.3 + 9.1;
          vec2 nodes[4];
          for (int k = 0; k < 4; k++) {
            vec2 offC = vec2(float(k & 1), float(k >> 1));
            vec2 cc = bCell + offC;
            float h1 = hash(cc + seed);
            float h2 = hash(cc + seed + 33.7);
            float ang = h1 * 6.2831853 + u_phase * (h2 > 0.5 ? 1.0 : -1.0);
            nodes[k] = cc + 0.5 + (vec2(h1, h2) - 0.5) * 0.42 + vec2(cos(ang), sin(ang)) * (0.24 * clamp(pTurb, 0.0, 1.5));
          }
          float maxL = 0.98;
          float lw = 0.015 * pSize * sqrt(depth);
          float lGlow = 0.0;
          for (int i = 0; i < 4; i++) {
            for (int j = i + 1; j < 4; j++) {
              float pd = distance(nodes[i], nodes[j]);
              if (pd < maxL) {
                vec2 pa = q - nodes[i];
                vec2 ba = nodes[j] - nodes[i];
                float hh = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
                float sd = length(pa - ba * hh);
                lGlow += (1.0 - smoothstep(lw * 0.25, lw * 1.6, sd)) * (1.0 - smoothstep(maxL * 0.45, maxL, pd));
              }
            }
          }
          accum += mix(u_g1, u_g0, 0.45) * lGlow * (0.65 / depth) * audioBoost;
          for (int i = 0; i < 4; i++) {
            float d = distance(q, nodes[i]);
            float h = hash(bCell + vec2(float(i & 1), float(i >> 1)) + seed);
            float tw = 0.65 + 0.35 * sin(u_phase * 2.0 + h * 12.566);
            float core = exp(-d * d / max(1e-5, (0.046 * pSize) * (0.046 * pSize) * 0.5)) * tw;
            float bR = (0.14 + 0.16 * h) * pSize;
            float bokeh = (1.0 - smoothstep(bR * 0.72, bR, d)) * 0.28 * tw * step(0.32, h);
            accum += mix(u_g0, u_g1, fract(h * 2.7)) * (core * 0.95 + bokeh) * (0.95 / depth) * audioBoost;
          }
        }
      } else {
        vec2 q = p * (4.0 * pDens) + flow * 3.2;
        vec2 v = layerCurlField(q * 0.6, u_phase);
        float stream = sin(dot(q, vec2(1.8, 1.8)) + length(v) * (2.5 + pTurb * 2.0) - u_phase * 2.0);
        float line = pow(max(0.0, stream), 6.0 / max(0.3, pSize));
        float nodes = smoothstep(0.75, 0.98, sin(q.x * 3.14159) * sin(q.y * 3.14159));
        accum = mix(u_g0, u_g1, 0.5 + 0.5 * sin(length(v) + u_phase)) * (line * 0.85 + nodes * 0.45) * audioBoost;
      }
      col = clamp(accum, 0.0, 1.0);
      cover = clamp(max(col.r, max(col.g, col.b)) * 1.35 + u_solidAlpha * 0.25, 0.0, 1.0);
    } else if (u_kind == 4) {
      // Procedural Media-Free GPU Visual Synthesizer (6 Modes)
      int gMode = int(u_genParams.x + 0.5);
      float gComp = clamp(u_genParams.y, 0.2, 3.0);
      float gSpd = max(0.1, u_genParams.z);
      float gAud = clamp(u_genParams.w, 0.0, 2.5);
      float ph = u_phase * max(1.0, floor(gSpd + 0.5));
      float subE = u_audioBands.x * gAud;
      float bassE = u_audioBands.y * gAud;
      float midE = u_audioBands.z * gAud;
      float highE = u_audioBands.w * gAud;

      if (gMode == 0) {
        // 0: Organic Plasma (Liquid Silk)
        vec2 q = p * (1.85 * gComp);
        vec2 w1 = vec2(
          genFbm(q + vec2(cos(ph), sin(ph)) * 0.75),
          genFbm(q + vec2(5.2, 1.3) - vec2(sin(ph), cos(ph)) * 0.65)
        );
        vec2 w2 = vec2(
          genFbm(q + 2.8 * w1 + vec2(1.7, 9.2) + bassE * 0.42),
          genFbm(q + 2.8 * w1 + vec2(8.3, 2.8) - subE * 0.35)
        );
        float silk = genFbm(q + 3.1 * w2);
        float sheen = pow(clamp(0.5 + 0.5 * sin(silk * 11.0 + ph + bassE * 2.4), 0.0, 1.0), 2.5);
        col = mix(u_g2, mix(u_g0, u_g1, clamp(w2.x * 1.35, 0.0, 1.0)), clamp(silk * 1.3, 0.0, 1.0));
        col += mix(u_g0, vec3(1.0), 0.45) * sheen * (0.42 + highE * 0.5);
        cover = 1.0;
      } else if (gMode == 1) {
        // 1: 3D Synth Wireframe Canyon
        float horizon = 0.1 + 0.03 * sin(ph) + subE * 0.03;
        if (p.y > horizon) {
          vec2 sunP = p - vec2(0.0, horizon + 0.18);
          float sunR = 0.22 * (1.0 + bassE * 0.18);
          float dist = length(sunP);
          float disc = 1.0 - smoothstep(sunR * 0.94, sunR, dist);
          float stripes = step(0.28, fract((p.y - horizon) * 28.0 - ph * 0.5));
          float sunMask = disc * mix(1.0, stripes, smoothstep(horizon + 0.22, horizon, p.y));
          float glow = exp(-dist * 4.5) * (0.65 + bassE * 0.45);
          float stars = pow(hash(floor(p * 140.0)), 24.0) * smoothstep(horizon + 0.05, 0.5, p.y) * (0.6 + highE);
          col = u_g2 + mix(u_g1, u_g0, clamp((p.y - horizon) * 2.5, 0.0, 1.0)) * glow + mix(u_g0, vec3(1.0), 0.35) * sunMask + vec3(stars);
        } else {
          float dy = max(0.004, horizon - p.y);
          float z = 0.30 / dy;
          float x3 = p.x * z * 1.35;
          float zScroll = z + (ph / 6.2831853) * 8.0;
          float canyonWall = smoothstep(0.18, 1.15, abs(p.x) * 1.65);
          float elev = genFbm(vec2(x3 * 0.28 * gComp, zScroll * 0.22)) * canyonWall * (1.1 + bassE * 1.1);
          vec2 grid = fract(vec2(x3 * gComp, zScroll * gComp) + vec2(0.0, elev * 1.6));
          vec2 dG = min(grid, 1.0 - grid);
          float lw = clamp(0.03 + dy * 0.065, 0.014, 0.085);
          float wire = max(1.0 - smoothstep(0.0, lw, dG.x), 1.0 - smoothstep(0.0, lw * 1.2, dG.y));
          float fog = exp(-z * 0.075);
          vec3 wireCol = mix(u_g1, u_g0, clamp(elev * 0.75 + bassE * 0.4, 0.0, 1.0));
          vec3 hGlow = u_g2 + u_g0 * 0.32 * exp(-dy * 10.0);
          col = mix(hGlow, u_g2 * 0.6 + wireCol * (0.18 + 1.35 * wire), fog);
        }
        cover = 1.0;
      } else if (gMode == 2) {
        // 2: Volumetric Cosmic Nebula Raymarching
        vec2 rp = rot(ph * 0.15) * p * (1.2 * gComp);
        vec3 acc = u_g2 * 0.65;
        float tr = 1.0;
        for (int i = 0; i < 8; i++) {
          float fi = float(i);
          float z = 0.4 + fi * 0.32;
          vec2 slice = rot(fi * 0.38 + sin(ph) * 0.2) * (rp * z) + vec2(cos(ph + fi), sin(ph - fi)) * 0.45;
          float dens = smoothstep(0.36, 0.88, genFbm(slice + bassE * 0.28));
          vec3 nebCol = mix(u_g0, u_g1, fract(fi * 0.21 + dens * 0.8));
          float core = exp(-length(rp) * (1.6 - bassE * 0.35));
          acc += tr * dens * (nebCol * (0.36 + midE * 0.35) + vec3(1.0, 0.95, 1.0) * core * 0.22);
          tr *= (1.0 - dens * 0.28);
        }
        float star = pow(hash(floor((p + 0.5) * 160.0)), 26.0) * (0.7 + highE * 1.2);
        col = clamp(acc + vec3(star), 0.0, 1.0);
        cover = 1.0;
      } else if (gMode == 3) {
        // 3: Audio-Reactive Kinetic Typography (samples rendered title canvas in u_src)
        float rows = max(1.0, floor(1.0 + gComp * 2.5));
        float punch = 1.0 - clamp(bassE * 0.22, 0.0, 0.38);
        vec2 kp = p * punch;
        kp.x += sin(kp.y * 9.0 + ph) * 0.035 * (0.3 + midE);
        float a = aspect();
        vec2 baseUv = vec2(kp.x / max(a, 1e-3), kp.y) * rows + 0.5;
        float rowIdx = floor(baseUv.y);
        float dir = mod(abs(rowIdx), 2.0) < 0.5 ? 1.0 : -1.0;
        float scroll = (ph / 6.2831853) * dir;
        vec2 tuv = fract(vec2(baseUv.x + scroll, baseUv.y));
        tuv.y = 1.0 - tuv.y;
        float chr = (0.004 + 0.016 * (bassE + highE)) * gComp;
        float rA = texture(u_src, fract(tuv + vec2(chr, 0.0))).a;
        float gA = texture(u_src, tuv).a;
        float bA = texture(u_src, fract(tuv - vec2(chr, 0.0))).a;
        vec3 txtCol = vec3(rA, gA, bA) * mix(u_g0, u_g1, 0.5 + 0.5 * sin(rowIdx * 1.4 + ph));
        txtCol = mix(txtCol, vec3(1.0), gA * 0.65);
        float gridGlow = 0.06 * (1.0 - smoothstep(0.0, 0.04, abs(fract(baseUv.y) - 0.5)));
        col = clamp(u_g2 + u_g1 * gridGlow + txtCol * (1.0 + bassE * 0.35), 0.0, 1.0);
        cover = clamp(u_solidAlpha + max(rA, max(gA, bA)), 0.0, 1.0);
      } else if (gMode == 4) {
        // 4: French Touch Club Laser Grid (Volumetric Beams)
        float haze = 0.45 + 0.55 * genFbm(p * 2.4 + vec2(cos(ph), sin(ph)) * 0.6);
        vec3 beams = vec3(0.0);
        int nBeams = int(clamp(floor(4.0 + gComp * 3.0), 3.0, 9.0));
        for (int i = 0; i < 9; i++) {
          if (i >= nBeams) break;
          float fi = float(i);
          float normI = (fi / max(1.0, float(nBeams - 1))) - 0.5;
          vec2 orig = vec2(normI * 0.9, 0.56);
          float sweep = normI * (0.85 + bassE * 0.55) + 0.38 * sin(ph + fi * 0.9);
          vec2 dir = normalize(vec2(sin(sweep), -cos(sweep)));
          vec2 rel = p - orig;
          float proj = max(0.0, dot(rel, dir));
          float perp = length(rel - dir * proj);
          float core = exp(-perp * (95.0 / max(0.4, gComp))) * smoothstep(0.0, 0.08, proj);
          float halo = exp(-perp * 14.0) * 0.28 * haze * smoothstep(0.0, 0.15, proj);
          vec3 bCol = mix(u_g0, u_g1, fract(fi * 0.31 + 0.5 * sin(ph)));
          beams += bCol * (core * 1.35 + halo) * (0.8 + bassE * 0.65 + highE * 0.5);
        }
        float floorLine = exp(-abs(p.y + 0.36) * 28.0) * (0.35 + subE * 0.5);
        col = clamp(u_g2 + beams + u_g0 * floorLine, 0.0, 1.0);
        cover = 1.0;
      } else if (gMode == 5) {
        // 5: Voronoi Liquid Crystals & Caustics
        vec2 q = p * (3.6 * gComp) + layerCurlField(p * 1.6, ph) * (0.18 + bassE * 0.22);
        vec2 v1 = voronoi2D(q, ph);
        vec2 v2 = voronoi2D(q * 1.85 + vec2(3.7, 7.1), -ph);
        float edge1 = v1.y - v1.x;
        float edge2 = v2.y - v2.x;
        float caustic1 = pow(max(0.0, 1.0 - edge1 * 2.8), 3.4);
        float caustic2 = pow(max(0.0, 1.0 - edge2 * 3.2), 4.0);
        float facet = clamp(1.0 - v1.x * 1.15, 0.0, 1.0);
        col = mix(u_g2, mix(u_g1, u_g0, facet), 0.55 + 0.35 * sin(v1.x * 6.0 - ph));
        col += mix(u_g0, vec3(1.0), 0.55) * (caustic1 * 0.95 + caustic2 * 0.55) * (0.85 + bassE * 0.6 + highE * 0.45);
        cover = 1.0;
      } else if (gMode == 6) {
        // 6: Neon · Infinite 3D Tunnel
        float r = max(0.008, length(p));
        float z = (0.32 * gComp) / r - (ph / 6.2831853) * 4.0;
        float ang = atan(p.y, p.x) + sin(z * 0.45 + ph) * (0.35 + bassE * 0.45);
        float spokes = abs(sin(ang * floor(4.0 + gComp * 4.0)));
        float rings = abs(sin(z * 3.14159265));
        float neonRing = pow(max(0.0, 1.0 - rings), 6.0) * (1.1 + bassE * 1.2);
        float neonSpoke = pow(max(0.0, 1.0 - spokes), 8.0) * (0.85 + highE * 0.9);
        float depthFog = clamp(r * 2.8, 0.0, 1.0);
        float coreGlow = exp(-r * 8.5) * (0.7 + subE * 0.8);
        vec3 gridCol = mix(u_g0, u_g1, 0.5 + 0.5 * sin(z * 0.8 + ph));
        col = u_g2 + gridCol * (neonRing + neonSpoke) * depthFog + mix(u_g1, vec3(1.0), 0.4) * coreGlow;
        cover = 1.0;
      } else if (gMode == 7) {
        // 7: Stage · Kaleidoscope Mandala
        float r = length(p);
        float folds = max(3.0, floor(4.0 + gComp * 4.0));
        float sector = 6.2831853 / folds;
        float ang = mod(atan(p.y, p.x) + ph * 0.25, sector);
        ang = abs(ang - sector * 0.5);
        vec2 kp = vec2(cos(ang), sin(ang)) * r * (2.2 + bassE * 0.45);
        for (int i = 0; i < 4; i++) {
          kp = abs(kp) - vec2(0.32 + 0.06 * sin(ph + float(i)), 0.28 + 0.05 * cos(ph * 2.0));
          kp = rot(0.55 + 0.15 * sin(ph)) * kp * 1.28;
        }
        float dLine = min(abs(kp.x), abs(kp.y));
        float glow = exp(-dLine * 16.0) * (1.05 + bassE * 0.8);
        float fine = 1.0 - smoothstep(0.004, 0.018, dLine);
        float mandala = 0.5 + 0.5 * sin(length(kp) * 10.0 - ph * 2.0);
        col = mix(u_g2, mix(u_g0, u_g1, mandala), glow * 0.85) + mix(u_g0, vec3(1.0), 0.55) * (fine * 0.9 + glow * 0.45 * (1.0 + highE));
        cover = 1.0;
      } else if (gMode == 8) {
        // 8: 1970s Overhead-Projector Liquid Light Show (Heated Mineral Oils & Aniline Dyes)
        vec2 warp = layerCurlField(p * (1.35 * gComp), ph) * (0.22 + bassE * 0.18);
        vec2 qp = p + warp;
        float fieldA = 0.0;
        float fieldB = 0.0;
        int nBlobs = int(clamp(floor(4.0 + gComp * 2.5), 4.0, 8.0));
        for (int i = 0; i < 8; i++) {
          if (i >= nBlobs) break;
          float fi = float(i);
          float a1 = ph + fi * 1.91;
          float a2 = -ph * 1.0 + fi * 2.47;
          vec2 cA = vec2(cos(a1) * (0.34 + 0.08 * sin(ph + fi)), sin(a1 * 1.0 + fi * 0.7) * 0.26);
          vec2 cB = vec2(sin(a2 + 1.1) * 0.36, cos(a2 + fi * 0.9) * (0.28 + 0.06 * cos(ph)));
          float rA = (0.11 + 0.045 * fract(fi * 0.37)) * (1.0 + bassE * 0.22);
          float rB = (0.10 + 0.040 * fract(fi * 0.53)) * (1.0 + subE * 0.20);
          fieldA += (rA * rA) / max(0.006, dot(qp - cA, qp - cA));
          fieldB += (rB * rB) / max(0.006, dot(qp - cB, qp - cB));
        }
        float oilA = smoothstep(0.72, 1.38, fieldA);
        float oilB = smoothstep(0.72, 1.38, fieldB);
        // Meniscus surface-tension highlight rim around oil droplets
        float meniscusA = exp(-pow((fieldA - 1.02) * 4.2, 2.0)) * 0.55;
        float meniscusB = exp(-pow((fieldB - 1.02) * 4.2, 2.0)) * 0.55;
        vec3 dyeA = mix(u_g0, vec3(1.0, 0.96, 0.88), clamp((fieldA - 1.2) * 0.28, 0.0, 0.55));
        vec3 dyeB = mix(u_g1, vec3(1.0, 0.94, 0.92), clamp((fieldB - 1.2) * 0.28, 0.0, 0.55));
        // Translucent subtractive/screen dye layering over overhead projector glass dish
        vec3 dish = u_g2 + (u_g0 + u_g1) * 0.06 * exp(-dot(p, p) * 2.2);
        vec3 mixOil = mix(dish, dyeA, oilA * 0.88);
        mixOil = mix(mixOil, screen(mixOil * 0.65, dyeB * 0.95), oilB * 0.86);
        mixOil += mix(u_g0, vec3(1.0, 0.95, 0.85), 0.5) * (meniscusA + meniscusB) * (0.65 + highE * 0.5);
        // Projector circular condenser vignette + subtle warm film grain
        float dishVig = 1.0 - smoothstep(0.48, 0.98, length(p) * 1.12) * 0.35;
        float fineGrain = (ihash(gl_FragCoord.xy, u_frame) - 0.5) * 0.032;
        col = clamp(mixOil * dishVig + fineGrain, 0.0, 1.0);
        cover = 1.0;
      } else {
        // 9: Aurora Gradient Mesh (Silky Editorial Multi-Anchor Mesh + Duotone Harmony + Fine Grain)
        vec2 mp = p * (0.85 + 0.35 * gComp);
        mp += layerCurlField(mp * 0.95, ph) * (0.16 + bassE * 0.14);

        vec2 a0 = vec2(0.38 * cos(ph + 0.3), 0.26 * sin(ph + 0.8));
        vec2 a1 = vec2(-0.40 * cos(ph + 1.9), 0.28 * sin(ph * 1.0 - 0.6));
        vec2 a2 = vec2(0.25 * sin(ph - 1.2), -0.32 * cos(ph + 2.4));
        vec2 a3 = vec2(-0.30 * sin(ph + 2.7), -0.24 * sin(ph - 1.8));

        float w0 = exp(-dot(mp - a0, mp - a0) * (2.6 + 0.5 * gComp)) * (1.0 + bassE * 0.35);
        float w1 = exp(-dot(mp - a1, mp - a1) * (2.4 + 0.5 * gComp)) * (1.0 + midE * 0.30);
        float w2 = exp(-dot(mp - a2, mp - a2) * 2.1);
        float w3 = exp(-dot(mp - a3, mp - a3) * 2.5);
        float wBase = 0.38;

        vec3 cMid = mix(u_g0, u_g1, 0.5 + 0.35 * sin(ph));
        vec3 cSoft = mix(u_g1, u_g2, 0.45);
        vec3 mesh = (u_g0 * w0 + u_g1 * w1 + cMid * w2 + cSoft * w3 + u_g2 * wBase)
                  / max(1e-4, w0 + w1 + w2 + w3 + wBase);

        // Flowing aurora ribbon sheen
        float ribbon = sin(mp.x * 3.4 + sin(mp.y * 2.8 + ph) * 1.6 - ph);
        float veil = pow(0.5 + 0.5 * ribbon, 3.0) * (0.24 + highE * 0.32);
        mesh = screen(mesh, clamp(mix(u_g0, u_g1, 0.5 + 0.5 * cos(ph)) * veil, 0.0, 1.0));

        // Tactile editorial micro-grain (eliminates banding & adds analog warmth)
        float nFrames = max(1.0, floor(u_loop * 24.0 + 0.5));
        float gf = mod(floor(u_time / u_loop * nFrames), nFrames);
        float grain = (ihash(floor(gl_FragCoord.xy / max(1.0, u_res.y / 1080.0)), gf * 5.0 + 3.0) - 0.5) * 0.042;
        col = clamp(mesh + grain, 0.0, 1.0);
        cover = 1.0;
      }
    } else if (u_kind == 5) {
      // Dedicated Audio Visualizer & Oscilloscope Layer (6 Modes: YouTube / Spotify Canvas / Analog XY)
      int vMode = int(u_visParams.x + 0.5);
      float vThick = clamp(u_visParams.y, 0.25, 3.0);
      float vGlow = clamp(u_visParams.z, 0.0, 2.5);
      float hasArt = u_visParams.w;
      float a = aspect();
      vec2 q = vec2(p.x / max(a, 1e-3), p.y); // normalized [-0.5, 0.5]
      vec3 sigCol = vec3(0.0);
      float sigAlpha = 0.0;

      if (vMode == 0) {
        // 0: Analog Neon Oscilloscope (Dual Stereo Trace + Derivative Anti-Aliasing)
        float u = clamp(q.x + 0.5, 0.0, 1.0);
        float du = 1.0 / 256.0;
        vec2 wC = visWaveLR(u) * 0.34;
        vec2 wN = visWaveLR(min(1.0, u + du)) * 0.34;
        vec2 slope = (wN - wC) / du;
        float dL = abs(p.y - wC.x) / sqrt(1.0 + slope.x * slope.x * 0.04);
        float dR = abs(p.y - wC.y) / sqrt(1.0 + slope.y * slope.y * 0.04);
        float bw = 0.0045 * vThick;
        float coreL = 1.0 - smoothstep(bw * 0.45, bw * 1.4, dL);
        float coreR = 1.0 - smoothstep(bw * 0.45, bw * 1.4, dR);
        float glowL = exp(-dL * (34.0 / max(0.35, vThick))) * (0.45 + vGlow * 0.55);
        float glowR = exp(-dR * (34.0 / max(0.35, vThick))) * (0.35 + vGlow * 0.45);
        float grid = (1.0 - smoothstep(0.0, 0.0025, abs(p.y))) * 0.14;
        sigCol = u_g0 * (coreL * 1.25 + glowL) + u_g1 * (coreR * 0.95 + glowR) + vec3(1.0) * max(coreL, coreR) * 0.45 + u_g0 * grid;
        sigAlpha = clamp(max(coreL + glowL, coreR + glowR) + grid * 0.5, 0.0, 1.0);
      } else if (vMode == 1) {
        // 1: Stereo XY Lissajous Vectorscope
        float minDist = 10.0;
        float trailAcc = 0.0;
        for (int i = 0; i < 96; i++) {
          float u0 = float(i) / 96.0;
          float u1 = float(i + 1) / 96.0;
          vec2 ptA = visWaveLR(u0) * 0.38;
          vec2 ptB = visWaveLR(u1) * 0.38;
          vec2 pa = p - ptA;
          vec2 ba = ptB - ptA;
          float hSeg = clamp(dot(pa, ba) / max(1e-6, dot(ba, ba)), 0.0, 1.0);
          float dSeg = length(pa - ba * hSeg);
          minDist = min(minDist, dSeg);
          trailAcc += exp(-dSeg * (75.0 / max(0.4, vThick))) * (0.4 + 0.6 * u0);
        }
        float bw = 0.0042 * vThick;
        float core = 1.0 - smoothstep(bw * 0.4, bw * 1.5, minDist);
        float halo = clamp(trailAcc * 0.065 * (0.6 + vGlow * 0.7), 0.0, 1.2);
        float reticle = (1.0 - smoothstep(0.375, 0.382, abs(length(p) - 0.38))) * 0.16;
        sigCol = mix(u_g0, u_g1, clamp(length(p) * 2.2, 0.0, 1.0)) * (core * 1.25 + halo) + vec3(1.0) * core * 0.5 + u_g1 * reticle;
        sigAlpha = clamp(core + halo + reticle, 0.0, 1.0);
      } else if (vMode == 2) {
        // 2: Symmetric Fine Spectrum Bars + Mirror Reflection
        float bars = floor(48.0 * clamp(vThick, 0.5, 2.2));
        float symX = abs(q.x) * 2.0;
        float cellIdx = floor(symX * bars);
        float cellUv = fract(symX * bars);
        float specU = clamp(cellIdx / max(1.0, bars - 1.0), 0.0, 1.0);
        float amp = visSpec(specU) * 0.42;
        float barMask = smoothstep(0.14, 0.24, cellUv) * (1.0 - smoothstep(0.76, 0.86, cellUv));
        float above = p.y >= -0.06 ? 1.0 : 0.0;
        float relY = p.y + 0.06;
        float hBar = max(0.008, amp);
        float fillUp = above * (1.0 - smoothstep(hBar - 0.008, hBar + 0.004, relY)) * step(0.0, relY);
        float refl = (1.0 - above) * (1.0 - smoothstep(0.0, hBar * 0.55 + 0.01, -relY)) * exp(relY * 12.0) * 0.38;
        float glow = exp(-max(0.0, abs(relY) - hBar) * 24.0) * amp * vGlow * 0.55;
        vec3 bCol = mix(u_g0, u_g1, specU);
        sigCol = bCol * ((fillUp + refl) * barMask + glow) + vec3(1.0) * fillUp * barMask * smoothstep(hBar * 0.7, hBar, relY) * 0.55;
        sigAlpha = clamp((fillUp + refl) * barMask + glow, 0.0, 1.0);
      } else if (vMode == 3) {
        // 3: YouTube Radial Vinyl & 360° Spectrum Spikes
        float r = length(p);
        float ang = atan(p.y, p.x);
        float symU = abs(ang) / 3.14159265;
        float spikes = 96.0;
        float sIdx = floor(symU * spikes);
        float sFrac = fract(symU * spikes);
        float specVal = visSpec(sIdx / spikes);
        float baseR = 0.20 + u_audioBands.y * 0.022;
        float outerR = baseR + 0.012 + specVal * 0.20 * vThick;
        float spoke = smoothstep(0.12, 0.26, sFrac) * (1.0 - smoothstep(0.74, 0.88, sFrac));
        float ringBar = step(baseR, r) * (1.0 - smoothstep(outerR - 0.006, outerR + 0.005, r)) * spoke;
        float rim = exp(-abs(r - baseR) * 95.0) * (0.8 + u_audioBands.y * 0.8);
        float aura = exp(-max(0.0, r - baseR) * 14.0) * specVal * vGlow * 0.55;
        vec3 discCol = vec3(0.0);
        float discMask = 1.0 - smoothstep(baseR - 0.006, baseR, r);
        if (discMask > 0.001) {
          vec2 dUv = (rot(u_time * 0.65) * p) / (baseR * 2.0) + 0.5;
          dUv.y = 1.0 - dUv.y;
          if (hasArt > 0.5) {
            discCol = texture(u_src, clamp(dUv, 0.0, 1.0)).rgb;
          } else {
            float grooves = 0.5 + 0.5 * sin(r * 260.0);
            float label = 1.0 - smoothstep(baseR * 0.42, baseR * 0.45, r);
            discCol = mix(vec3(0.06 + grooves * 0.03), mix(u_g0, u_g1, dUv.x), label);
          }
          float spindle = 1.0 - smoothstep(0.014, 0.018, r);
          discCol *= (1.0 - spindle);
        }
        vec3 rayCol = mix(u_g0, u_g1, symU);
        sigCol = discCol * discMask + rayCol * (ringBar * 1.25 + rim + aura) + vec3(1.0) * ringBar * 0.35;
        sigAlpha = clamp(discMask + ringBar + rim + aura, 0.0, 1.0);
      } else if (vMode == 4) {
        // 4: Spotify Canvas 9:16 Vertical Ring & Flowing Harmonic Wave
        float r = length(p);
        float ang = atan(p.y, p.x);
        float waveMod = visWaveLR(abs(ang) / 3.14159265).x * 0.045 * vThick;
        float ringR = 0.24 + u_audioBands.y * 0.035 + waveMod;
        float dRing = abs(r - ringR);
        float ringCore = 1.0 - smoothstep(0.003 * vThick, 0.010 * vThick, dRing);
        float ringGlow = exp(-dRing * (22.0 / max(0.4, vThick))) * (0.65 + vGlow * 0.55);
        float vU = clamp(p.y + 0.5, 0.0, 1.0);
        float vWave = visWaveLR(vU).y * 0.18;
        float dVert = abs(p.x - vWave);
        float vertRibbon = exp(-dVert * (38.0 / max(0.4, vThick))) * 0.55;
        sigCol = mix(u_g0, u_g1, 0.5 + 0.5 * sin(ang + u_phase)) * (ringCore * 1.3 + ringGlow) + u_g1 * vertRibbon + vec3(1.0) * ringCore * 0.45;
        sigAlpha = clamp(ringCore + ringGlow + vertRibbon, 0.0, 1.0);
      } else {
        // 5: Multi-Layer 3D Spectral Ribbons
        for (int k = 0; k < 6; k++) {
          float fk = float(k) / 5.0;
          float baseY = -0.28 + fk * 0.11;
          float u = clamp(abs(q.x) * 2.0 * (0.65 + fk * 0.35), 0.0, 1.0);
          float sVal = visSpec(clamp(u * 0.8 + fk * 0.15, 0.0, 1.0));
          float yCurve = baseY + sVal * (0.24 - fk * 0.025) * vThick + 0.015 * sin(q.x * 10.0 + u_phase + fk * 2.0);
          float d = abs(p.y - yCurve);
          float line = 1.0 - smoothstep(0.0025 * vThick, 0.0075 * vThick, d);
          float underGlow = step(p.y, yCurve) * exp(-(yCurve - p.y) * 18.0) * 0.24;
          vec3 rCol = mix(u_g0, u_g1, fk);
          float depthFade = 1.0 - fk * 0.55;
          sigCol += (rCol * (line * 1.2 + underGlow * (0.5 + vGlow * 0.5)) + vec3(1.0) * line * 0.35) * depthFade;
          sigAlpha = clamp(sigAlpha + (line + underGlow) * depthFade, 0.0, 1.0);
        }
      }

      col = clamp(mix(u_g2 * u_solidAlpha, u_g2, 0.0) + u_g2 * u_solidAlpha * (1.0 - sigAlpha * 0.5) + sigCol, 0.0, 1.0);
      cover = clamp(max(u_solidAlpha, sigAlpha), 0.0, 1.0);
    } else {
      float a = aspect();
      float h = u_fit == 0 ? max(1.0, a / u_srcAspect) : min(1.0, a / u_srcAspect);
      vec2 suv = vec2(p.x / (u_srcAspect * h), p.y / h) + 0.5;
      frameUv = vec2(suv.x, 1.0 - suv.y);
      boxSizeP = vec2(u_srcAspect * h, h);
      bool outside = any(lessThan(suv, vec2(0.0))) || any(greaterThan(suv, vec2(1.0)));
      vec2 s = outside ? mirror(suv) : suv;
      s.y = 1.0 - s.y;
      if (abs(u_depthParams.x) > 0.0001) {
        vec2 pDir = u_depthParams.zw * u_depthParams.x;
        vec2 cur = s;
        for (int pi = 0; pi < 4; pi++) {
          float dv = texture(u_depthTex, clamp(cur, 0.0, 1.0)).r;
          cur = s - pDir * (dv - u_depthParams.y) * (0.25 * float(pi + 1));
        }
        s = clamp(cur, 0.002, 0.998);
      }
      matteUv = clamp(frameUv, 0.0, 1.0);
      // Enlarged (a 1080p clip in a 2160 frame): Catmull-Rom. Reduced: the
      // mipmaps, which keep fine detail from shimmering.
      vec2 grain = fwidth(s * vec2(textureSize(u_src, 0)));
      bool reduced = max(grain.x, grain.y) > 1.0;
      vec4 src;
      if (u_xfade > 0.0005 && u_optFlow > 0.005) {
        // GPU Bidirectional Multi-Scale Lucas-Kanade Optical Flow Interpolation
        vec2 texSz = max(vec2(16.0), vec2(textureSize(u_src, 0)));
        vec2 stepCoarse = 3.5 / texSz;
        vec2 stepFine = 1.25 / texSz;
        // Coarse MIP gradient estimation
        float cAx1 = luma(textureLod(u_src, clamp(s + vec2(stepCoarse.x, 0.0), 0.0, 1.0), 2.0).rgb);
        float cAx0 = luma(textureLod(u_src, clamp(s - vec2(stepCoarse.x, 0.0), 0.0, 1.0), 2.0).rgb);
        float cBx1 = luma(textureLod(u_src2, clamp(s + vec2(stepCoarse.x, 0.0), 0.0, 1.0), 2.0).rgb);
        float cBx0 = luma(textureLod(u_src2, clamp(s - vec2(stepCoarse.x, 0.0), 0.0, 1.0), 2.0).rgb);
        float cAy1 = luma(textureLod(u_src, clamp(s + vec2(0.0, stepCoarse.y), 0.0, 1.0), 2.0).rgb);
        float cAy0 = luma(textureLod(u_src, clamp(s - vec2(0.0, stepCoarse.y), 0.0, 1.0), 2.0).rgb);
        float cBy1 = luma(textureLod(u_src2, clamp(s + vec2(0.0, stepCoarse.y), 0.0, 1.0), 2.0).rgb);
        float cBy0 = luma(textureLod(u_src2, clamp(s - vec2(0.0, stepCoarse.y), 0.0, 1.0), 2.0).rgb);
        float cIx = 0.25 * ((cAx1 - cAx0) + (cBx1 - cBx0));
        float cIy = 0.25 * ((cAy1 - cAy0) + (cBy1 - cBy0));
        float cIt = luma(textureLod(u_src2, s, 2.0).rgb) - luma(textureLod(u_src, s, 2.0).rgb);
        vec2 flowCoarse = -cIt * vec2(cIx, cIy) / (cIx * cIx + cIy * cIy + 0.0065) * stepCoarse * 2.0;

        // Fine residual refinement around coarse flow
        vec2 sShiftA = clamp(s - flowCoarse * u_xfade, 0.0, 1.0);
        vec2 sShiftB = clamp(s + flowCoarse * (1.0 - u_xfade), 0.0, 1.0);
        float fIx = 0.5 * (luma(textureLod(u_src, clamp(sShiftA + vec2(stepFine.x, 0.0), 0.0, 1.0), 0.5).rgb) - luma(textureLod(u_src, clamp(sShiftA - vec2(stepFine.x, 0.0), 0.0, 1.0), 0.5).rgb));
        float fIy = 0.5 * (luma(textureLod(u_src, clamp(sShiftA + vec2(0.0, stepFine.y), 0.0, 1.0), 0.5).rgb) - luma(textureLod(u_src, clamp(sShiftA - vec2(0.0, stepFine.y), 0.0, 1.0), 0.5).rgb));
        float fIt = luma(textureLod(u_src2, sShiftB, 0.5).rgb) - luma(textureLod(u_src, sShiftA, 0.5).rgb);
        vec2 flowFine = -fIt * vec2(fIx, fIy) / (fIx * fIx + fIy * fIy + 0.008) * stepFine * 1.6;

        vec2 totalFlow = (flowCoarse + flowFine) * u_optFlow;
        float fLen = length(totalFlow);
        if (fLen > 0.048) totalFlow *= 0.048 / fLen;

        vec2 uvA = clamp(s - totalFlow * u_xfade, 0.0, 1.0);
        vec2 uvB = clamp(s + totalFlow * (1.0 - u_xfade), 0.0, 1.0);
        vec4 colA = reduced ? texture(u_src, uvA) : sharpTex(u_src, uvA);
        vec4 colB = reduced ? texture(u_src2, uvB) : sharpTex(u_src2, uvB);
        src = mix(colA, colB, u_xfade);
      } else {
        src = reduced ? texture(u_src, s) : sharpTex(u_src, s);
        if (u_xfade > 0.0) src = mix(src, reduced ? texture(u_src2, s) : sharpTex(u_src2, s), u_xfade);
      }
      col = src.rgb;
      cover = outside && u_edge == 0 ? 0.0 : src.a;
    }
    // Chroma Key Pro (YCbCr Chromaticity Distance + Green/Blue Spill Suppression)
    if (u_chromaOn > 0.5) {
      vec2 pixC = rgbToCbCr(col);
      vec2 keyC = rgbToCbCr(u_chromaCol);
      float cDist = distance(pixC, keyC);
      float sim = max(0.01, u_chromaParams.x);
      float sm = max(0.005, u_chromaParams.y);
      float spill = clamp(u_chromaParams.z, 0.0, 1.0);
      float ckMask = smoothstep(sim, sim + sm, cDist);
      cover *= ckMask;
      if (spill > 0.01) {
        float spillZone = (1.0 - smoothstep(sim * 0.35, sim * 2.35, cDist)) * spill;
        float origLum = luma(col);
        if (u_chromaCol.g >= u_chromaCol.b && u_chromaCol.g >= u_chromaCol.r) {
          float limitG = mix(max(col.r, col.b), 0.5 * (col.r + col.b), 0.5);
          col.g = mix(col.g, min(col.g, limitG), spillZone);
        } else {
          float limitB = mix(max(col.r, col.g), 0.5 * (col.r + col.g), 0.5);
          col.b = mix(col.b, min(col.b, limitB), spillZone);
        }
        float newLum = max(1e-4, luma(col));
        col = clamp(col * mix(1.0, origLum / newLum, spillZone * 0.65), 0.0, 1.0);
      }
    }
    // Luma key: the dark (or, inverted, the light) parts turn transparent,
    // so a clip on black lays over the layers below.
    if (u_keyOn > 0.5) {
      float k = smoothstep(u_keyLow, u_keyLow + max(u_keySoft, 1e-3), luma(col));
      cover *= u_keyInv > 0.5 ? 1.0 - k : k;
    }
    // AI Subject Cutout + Interactive Pen Roto-Mask Matte
    if (u_hasMatte > 0.5) {
      float mAlpha = texture(u_matteTex, matteUv).r;
      cover *= clamp(mAlpha, 0.0, 1.0);
    }
    // Crop (Top/Bottom/Left/Right), Rounded Corners, Edge Feather, Border & Analytical SDF Drop Shadow
    if (u_frameStyle.w > 0.5) {
      float cL = u_crop.x;
      float cR = u_crop.y;
      float cT = u_crop.z;
      float cB = u_crop.w;
      vec2 cUv = 0.5 * vec2(cL + 1.0 - cR, cT + 1.0 - cB);
      vec2 halfUv = max(vec2(1e-4), 0.5 * vec2(1.0 - cL - cR, 1.0 - cT - cB));
      vec2 q = (frameUv - cUv) * boxSizeP;
      vec2 halfP = halfUv * boxSizeP;
      float minHalf = min(halfP.x, halfP.y);
      float rad = clamp(u_frameStyle.x, 0.0, 0.5) * 2.0 * minHalf;
      vec2 dBox = abs(q) - (halfP - rad);
      float sdf = length(max(dBox, 0.0)) + min(max(dBox.x, dBox.y), 0.0) - rad;
      float aa = max(1.0 / max(u_res.y * max(u_scale, 1e-3), 64.0), fwidth(sdf));
      float fth = u_frameStyle.y * 2.0 * minHalf;
      float cropMask = 1.0 - smoothstep(-max(aa, fth), aa, sdf);
      cover *= cropMask;

      if (u_frameStyle.z > 0.0005) {
        float bw = u_frameStyle.z * 2.0 * minHalf;
        float borderRing = smoothstep(-bw - aa, -bw + aa, sdf) * (1.0 - smoothstep(-aa, aa, sdf));
        col = mix(col, u_borderCol, borderRing);
        cover = max(cover, borderRing * cropMask);
      }

      if (u_shadowParams.x > 0.004) {
        vec2 shOff = rot(-u_rotation) * vec2(u_shadowParams.z, -u_shadowParams.w) / max(u_scale, 1e-3);
        vec2 dSh = abs(q - shOff) - (halfP - rad);
        float sdfSh = length(max(dSh, 0.0)) + min(max(dSh.x, dSh.y), 0.0) - rad;
        float shBlur = max(aa * 2.0, u_shadowParams.y * 2.4);
        float shA = (1.0 - smoothstep(-shBlur * 0.55, shBlur * 1.45, sdfSh)) * clamp(u_shadowParams.x, 0.0, 1.0);
        float combA = cover + shA * (1.0 - cover);
        col = combA > 1e-5 ? (col * cover + u_shadowCol * shA * (1.0 - cover)) / combA : col;
        cover = combA;
      }
    }
  }
  if (u_mode == 1) {
    outColor = vec4(col, cover);
    return;
  }
  float srcA = clamp(cover * u_opacity, 0.0, 1.0);
  if (u_keepAlpha == 1) {
    float baseA = clamp(base.a, 0.0, 1.0);
    float outA = srcA + baseA * (1.0 - srcA);
    vec3 blended = blendMode(base.rgb, col, u_blend);
    vec3 premul = (1.0 - srcA) * baseA * base.rgb + (1.0 - baseA) * srcA * col + srcA * baseA * blended;
    vec3 finalRgb = outA > 1e-5 ? premul / outA : vec3(0.0);
    outColor = vec4(clamp(finalRgb, 0.0, 1.0), outA);
    return;
  }
  vec3 c = blendMode(base.rgb, col, u_blend);
  outColor = vec4(mix(base.rgb, c, srcA), 1.0);
}`;

const PRESENT_FRAG = `${COMMON}
uniform int u_keepAlpha;
uniform int u_splitOn;
uniform float u_splitPos;
uniform int u_splitVertical;
uniform sampler2D u_dryTex;
void main() {
  vec4 wet = texture(u_tex, v_uv);
  vec4 chosen = wet;
  float lineOverlay = 0.0;
  if (u_splitOn == 1) {
    float coord = u_splitVertical == 1 ? v_uv.x : (1.0 - v_uv.y);
    vec4 dry = texture(u_dryTex, v_uv);
    chosen = coord < u_splitPos ? dry : wet;
    float pxSpan = u_splitVertical == 1 ? (1.5 / max(u_res.x, 1.0)) : (1.5 / max(u_res.y, 1.0));
    lineOverlay = 1.0 - smoothstep(0.0, pxSpan, abs(coord - u_splitPos));
  }
  vec3 c = chosen.rgb;
  // A whisper of dither: 8-bit output of smooth half-float gradients bands.
  // Uses uncorrelated 32-bit PCG integer hash (ihash) instead of fract-based
  // hash(gl_FragCoord.xy + u_frame) which caused right-to-left diagonal waves.
  c += (ihash(gl_FragCoord.xy, u_frame) - 0.5) / 255.0;
  c = mix(c, vec3(0.74, 0.67, 0.91), lineOverlay * 0.85);
  float outA = u_keepAlpha == 1 ? max(clamp(chosen.a, 0.0, 1.0), lineOverlay) : 1.0;
  outColor = vec4(clamp(c, 0.0, 1.0), outA);
}`;

const CLEAR_FRAG = `${COMMON}
uniform vec3 u_color;
uniform float u_clearAlpha;
void main() { outColor = vec4(u_color, u_clearAlpha); }`;

// Half-size step of the blur chain: four bilinear taps one source texel off
// centre (a 4 × 4 tent), the first step optionally keeping only what is
// brighter than a threshold (bloom, halation), with a soft knee. Alpha is
// blurred along (a layer's edges soften); only what shows can glow.
const DOWN_FRAG = `${COMMON}
uniform vec2 u_texel;
uniform float u_pre, u_threshold, u_knee;
vec3 prefilter(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - u_threshold + u_knee, 0.0, 2.0 * u_knee);
  rq = rq * rq / (4.0 * u_knee + 1e-5);
  return c * max(rq, br - u_threshold) / max(br, 1e-5);
}
void main() {
  vec2 o = u_texel;
  vec4 c = texture(u_tex, v_uv + vec2(-o.x, -o.y)) + texture(u_tex, v_uv + vec2(o.x, -o.y))
         + texture(u_tex, v_uv + vec2(-o.x, o.y)) + texture(u_tex, v_uv + vec2(o.x, o.y));
  c *= 0.25;
  if (u_pre > 0.5) c.rgb = prefilter(c.rgb * c.a);
  outColor = c;
}`;

// One direction of a Gaussian, radius in texels of the level it runs on
// (the chain shrinks the image first, so this never needs many taps).
const GAUSS_FRAG = `${COMMON}
uniform vec2 u_dir;
uniform float u_radius;
void main() {
  float sigma = max(u_radius / 3.0, 0.3);
  int n = int(min(ceil(u_radius), 32.0));
  vec4 acc = texture(u_tex, v_uv);
  float wsum = 1.0;
  for (int i = 1; i <= 32; i++) {
    if (i > n) break;
    float fi = float(i);
    float w = exp(-fi * fi / (2.0 * sigma * sigma));
    acc += (texture(u_tex, v_uv + u_dir * fi) + texture(u_tex, v_uv - u_dir * fi)) * w;
    wsum += 2.0 * w;
  }
  outColor = acc / wsum;
}`;

// One step back up the wide glow's chain: this level plus the coarser
// levels already added up, weighted by the spread.
const COMBINE_FRAG = `${COMMON}
uniform float u_spread;
void main() {
  vec4 fine = texture(u_tex, v_uv);
  outColor = vec4(fine.rgb + texture(u_prev, v_uv).rgb * u_spread, fine.a);
}`;

// Zone Mask (spatial & luminance mask) applied to any effect.
const MASK_FRAG = `${COMMON}
uniform sampler2D u_dry;
uniform int u_maskShape;
uniform vec2 u_maskCenter;
uniform vec2 u_maskRadius;
uniform float u_maskFeather;
uniform float u_maskAngle;
uniform float u_maskInvert;
uniform vec2 u_maskLuma;
void main() {
  vec4 wet = texture(u_tex, v_uv);
  vec4 dry = texture(u_dry, v_uv);
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 center = vec2(0.5) + u_maskCenter * 0.5;
  vec2 d = v_uv - center;
  d.x *= aspect;
  float ca = cos(-u_maskAngle), sa = sin(-u_maskAngle);
  vec2 p = vec2(ca * d.x - sa * d.y, sa * d.x + ca * d.y);
  float f = max(0.003, u_maskFeather);
  float m = 1.0;
  if (u_maskShape == 1) {
    vec2 r = max(vec2(0.02), u_maskRadius * 0.5);
    float dist = length(p / r);
    m = 1.0 - smoothstep(1.0 - f * 0.5, 1.0 + f * 0.5, dist);
  } else if (u_maskShape == 2) {
    m = smoothstep(-f * 0.5, f * 0.5, p.y);
  } else if (u_maskShape == 3) {
    float halfW = max(0.015, u_maskRadius.y * 0.45);
    m = 1.0 - smoothstep(halfW - f * 0.35, halfW + f * 0.35, abs(p.y));
  } else if (u_maskShape == 4) {
    float Y = luma(dry.rgb);
    float lo = smoothstep(u_maskLuma.x - f * 0.25, u_maskLuma.x + f * 0.25, Y);
    float hi = 1.0 - smoothstep(u_maskLuma.y - f * 0.25, u_maskLuma.y + f * 0.25, Y);
    m = clamp(lo * hi, 0.0, 1.0);
  }
  if (u_maskInvert > 0.5) m = 1.0 - m;
  outColor = mix(dry, wet, clamp(m, 0.0, 1.0));
}`;

// GPU NLE Shader Transitions between outgoing scene (u_tex) and incoming scene (u_prev)
// 1: whipPan, 2: flashHalation, 3: lumaMelt, 4: glitchCut, 5: datamoshBridge, 6: zoomPortal, 7: prismWipe
const TRANSITION_FRAG = `${COMMON}
uniform int u_transType;
uniform float u_prog;

vec2 mirUv(vec2 uv) { return 1.0 - abs(1.0 - mod(uv, 2.0)); }

void main() {
  float pr = clamp(u_prog, 0.0, 1.0);
  if (pr <= 0.0005) { outColor = texture(u_tex, v_uv); return; }
  if (pr >= 0.9995) { outColor = texture(u_prev, v_uv); return; }
  float bell = sin(pr * 3.14159265);

  if (u_transType == 1) {
    // 1: Whip Pan (Motion Blur + Chromatic Fringe)
    float s = pr * pr * (3.0 - 2.0 * pr);
    float blurSpan = bell * 0.22;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 10; i++) {
      float off = ((float(i) / 9.0) - 0.5) * blurSpan;
      float xShift = v_uv.x + s + off;
      float pickB = step(1.0, xShift);
      vec2 sampleUv = vec2(fract(xShift), v_uv.y);
      float chr = bell * 0.012;
      vec3 cA = vec3(
        texture(u_tex, mirUv(sampleUv + vec2(chr, 0.0))).r,
        texture(u_tex, mirUv(sampleUv)).g,
        texture(u_tex, mirUv(sampleUv - vec2(chr, 0.0))).b
      );
      vec3 cB = vec3(
        texture(u_prev, mirUv(sampleUv + vec2(chr, 0.0))).r,
        texture(u_prev, mirUv(sampleUv)).g,
        texture(u_prev, mirUv(sampleUv - vec2(chr, 0.0))).b
      );
      acc += mix(cA, cB, pickB);
    }
    outColor = vec4(acc / 10.0, 1.0);
    return;
  }

  if (u_transType == 2) {
    // 2: Flash Halation
    float zoom = 1.0 - bell * 0.06;
    vec2 uvZ = (v_uv - 0.5) * zoom + 0.5;
    vec3 a = texture(u_tex, mirUv(uvZ)).rgb;
    vec3 b = texture(u_prev, mirUv(uvZ)).rgb;
    vec3 base = mix(a, b, pr);
    float flare = pow(bell, 1.35);
    float radial = exp(-length(v_uv - vec2(0.5 + 0.18 * cos(pr * 3.14), 0.5)) * 1.6);
    vec3 halation = vec3(1.0, 0.42, 0.16) * flare * (0.65 + 0.85 * radial) + vec3(1.0, 0.92, 0.82) * pow(flare, 2.6) * 0.9;
    outColor = vec4(clamp(screen(base, clamp(halation, 0.0, 1.0)) + halation * 0.32, 0.0, 1.0), 1.0);
    return;
  }

  if (u_transType == 3) {
    // 3: Luma Melt (Organic Liquid Luminance Melt)
    vec2 flow = vec2(vnoise(v_uv * 6.5 + pr * 2.0) - 0.5, vnoise(v_uv * 6.5 - pr * 2.4 + 9.1) - 0.5);
    vec3 a0 = texture(u_tex, v_uv).rgb;
    float lum = luma(a0);
    vec2 uvA = mirUv(v_uv + flow * pr * 0.28 + vec2(0.0, -pr * (0.12 + lum * 0.22)));
    vec2 uvB = mirUv(v_uv - flow * (1.0 - pr) * 0.24 + vec2(0.0, (1.0 - pr) * 0.12));
    float mask = smoothstep(pr * 1.35 - 0.35, pr * 1.35 + 0.05, lum * 0.7 + vnoise(v_uv * 5.0) * 0.3);
    vec3 col = mix(texture(u_prev, uvB).rgb, texture(u_tex, uvA).rgb, mask * (1.0 - pr));
    outColor = vec4(col, 1.0);
    return;
  }

  if (u_transType == 4) {
    // 4: Glitch Cut (Cyber Slice + RGB Split)
    float row = floor(v_uv.y * 26.0);
    float rnd = hash(vec2(row, floor(pr * 18.0)));
    float jitter = (rnd - 0.5) * 0.24 * bell * step(0.35, rnd);
    float rgb = 0.025 * bell;
    vec2 uvJ = mirUv(vec2(v_uv.x + jitter, v_uv.y));
    float chooseB = step(rnd * 0.85 + 0.075, pr);
    vec3 cA = vec3(texture(u_tex, mirUv(uvJ + vec2(rgb, 0.0))).r, texture(u_tex, uvJ).g, texture(u_tex, mirUv(uvJ - vec2(rgb, 0.0))).b);
    vec3 cB = vec3(texture(u_prev, mirUv(uvJ + vec2(rgb, 0.0))).r, texture(u_prev, uvJ).g, texture(u_prev, mirUv(uvJ - vec2(rgb, 0.0))).b);
    vec3 res = mix(cA, cB, chooseB);
    if (rnd > 0.86) res = vec3(1.0) - res * 0.5;
    outColor = vec4(clamp(res, 0.0, 1.0), 1.0);
    return;
  }

  if (u_transType == 5) {
    // 5: Datamosh Bridge (16x16 Macroblock P-Frame Advection)
    vec2 blockGrid = max(vec2(24.0, 14.0), floor(u_res / 18.0));
    vec2 cell = floor(v_uv * blockGrid) / blockGrid;
    vec3 bCenterA = texture(u_tex, cell + 0.5 / blockGrid).rgb;
    vec3 bRightA = texture(u_tex, mirUv(cell + vec2(1.5, 0.5) / blockGrid)).rgb;
    vec3 bUpA = texture(u_tex, mirUv(cell + vec2(0.5, 1.5) / blockGrid)).rgb;
    vec2 motion = vec2(luma(bRightA) - luma(bCenterA), luma(bUpA) - luma(bCenterA)) * 1.8;
    vec2 moshUv = mirUv(v_uv + motion * bell * 0.35);
    vec3 smearedA = texture(u_tex, moshUv).rgb;
    vec3 incomingB = texture(u_prev, mirUv(v_uv - motion * (1.0 - pr) * 0.18)).rgb;
    float blockHash = hash(cell * 113.7);
    float reveal = smoothstep(blockHash * 0.65, blockHash * 0.65 + 0.35, pr);
    outColor = vec4(mix(smearedA, incomingB, reveal), 1.0);
    return;
  }

  if (u_transType == 6) {
    // 6: Zoom Portal (Hyper-Lens Spin & Radial Blur)
    vec2 d = v_uv - 0.5;
    float spinA = pr * 0.55;
    float spinB = -(1.0 - pr) * 0.55;
    float scaleA = 1.0 / (1.0 + pr * 1.45);
    float scaleB = 1.0 + (1.0 - pr) * 1.35;
    vec3 accA = vec3(0.0);
    vec3 accB = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float k = 1.0 + ((float(i) / 5.0) - 0.5) * bell * 0.22;
      accA += texture(u_tex, mirUv(rot(spinA) * (d * scaleA * k) + 0.5)).rgb;
      accB += texture(u_prev, mirUv(rot(spinB) * (d * scaleB * k) + 0.5)).rgb;
    }
    outColor = vec4(mix(accA / 6.0, accB / 6.0, pr * pr * (3.0 - 2.0 * pr)), 1.0);
    return;
  }

  // 7: Prism & Liquid Glass Wipe
  float diag = (v_uv.x * 0.78 + v_uv.y * 0.22);
  float wave = diag + (vnoise(v_uv * 7.0 + pr * 3.0) - 0.5) * 0.16;
  float front = pr * 1.36 - 0.18;
  float edge = exp(-pow((wave - front) * 8.5, 2.0));
  vec2 disp = vec2(0.045, 0.02) * edge;
  vec3 cA = vec3(
    texture(u_tex, mirUv(v_uv + disp * 1.3)).r,
    texture(u_tex, mirUv(v_uv + disp * 0.7)).g,
    texture(u_tex, mirUv(v_uv + disp * 0.2)).b
  );
  vec3 cB = vec3(
    texture(u_prev, mirUv(v_uv - disp * 1.3)).r,
    texture(u_prev, mirUv(v_uv - disp * 0.7)).g,
    texture(u_prev, mirUv(v_uv - disp * 0.2)).b
  );
  float m = 1.0 - smoothstep(front - 0.09, front + 0.09, wave);
  vec3 prismSpecular = vec3(0.85, 0.78, 1.0) * edge * 0.38;
  outColor = vec4(clamp(mix(cA, cB, m) + prismSpecular, 0.0, 1.0), 1.0);
}`;

// Track Matte Stencil Compositor (Alpha / Alpha Inv / Luma / Luma Inv)
const APPLY_MATTE_FRAG = `${COMMON}
uniform int u_matteMode;
void main() {
  vec4 fillCol = texture(u_tex, v_uv);
  vec4 stencil = texture(u_prev, v_uv);
  float m = 1.0;
  if (u_matteMode == 1) m = stencil.a;
  else if (u_matteMode == 2) m = 1.0 - stencil.a;
  else if (u_matteMode == 3) m = clamp(luma(stencil.rgb) * stencil.a, 0.0, 1.0);
  else if (u_matteMode == 4) m = 1.0 - clamp(luma(stencil.rgb) * stencil.a, 0.0, 1.0);
  outColor = vec4(fillCol.rgb, fillCol.a * clamp(m, 0.0, 1.0));
}`;

// 2.5D Camera Depth-of-Field Bokeh Disc Blur (16-tap Vogel Golden-Angle Kernel)
const DOF_FRAG = `${COMMON}
uniform float u_cocPx;
void main() {
  if (u_cocPx < 0.35) {
    outColor = texture(u_tex, v_uv);
    return;
  }
  vec2 texel = 1.0 / max(vec2(1.0), u_res);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  const int TAPS = 16;
  for (int i = 0; i < TAPS; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / float(TAPS)) * u_cocPx;
    float theta = fi * 2.39996323; // Golden angle
    vec2 off = vec2(cos(theta), sin(theta)) * r * texel;
    vec4 s = texture(u_tex, clamp(v_uv + off, 0.0, 1.0));
    // Bokeh specular aperture boost on bright highlights weighted by alpha
    float hl = 1.0 + pow(max(0.0, luma(s.rgb) - 0.58), 2.0) * 3.2 * s.a;
    float w = hl;
    acc += vec4(s.rgb * s.a, s.a) * w;
    wSum += w;
  }
  vec4 avg = acc / max(1e-4, wSum);
  vec3 unpremul = avg.a > 1e-4 ? avg.rgb / avg.a : vec3(0.0);
  outColor = vec4(clamp(unpremul, 0.0, 1.0), clamp(avg.a, 0.0, 1.0));
}`;

// effects.js: how an effect run on one layer alone treats its alpha.
const ALPHA_MODES = { keep: 1, light: 2 };

export const BLEND_MODES = [
    'normal', 'add', 'screen', 'multiply', 'overlay', 'softlight', 'hardlight', 'dodge', 'burn', 'linearburn',
    'subtract', 'divide', 'difference', 'exclusion', 'lighten', 'darken', 'hue', 'saturation', 'color', 'luminosity',
];

function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * The part of a video layer's clip that plays: from `in` to `out` seconds
 * (the whole clip by default), at least 0.05 s long.
 */
export function layerSection(layer, duration) {
    const d = Math.max(0, Number(duration) || 0);
    const inP = Math.min(Math.max(0, Number(layer.in) || 0), Math.max(0, d - 0.05));
    const rawOut = layer.out === undefined || layer.out === null ? d : Number(layer.out);
    const outP = Math.min(d, Math.max(inP + 0.05, Number.isFinite(rawOut) ? rawOut : d));
    return { inP, outP, length: outP - inP };
}

/** Length of the cross-fade of a 'crossfade' layer: at most half the section. */
export function layerFade(layer, length) {
    return Math.min(Math.max(0.04, Number(layer.fade) || 1), length / 2);
}

// How long one pass of the section lasts: twice the section going there
// and back; the section minus its fade when the end melts into the start.
function layerSpan(layer, length) {
    if (layer.mode === 'bounce') return 2 * length;
    if (layer.mode === 'crossfade') return length - layerFade(layer, length);
    return length;
}

/** The speed a layer really plays at: with fitLoop, a whole number of passes fills the loop. */
export function layerEffectiveSpeed(layer, duration, loop) {
    const speed = Math.max(0.01, Number(layer.speed) || 1);
    if (!layer.fitLoop || !(loop > 0) || !(duration > 0)) return speed;
    const span = layerSpan(layer, layerSection(layer, duration).length);
    const plays = Math.max(1, Math.round((loop * speed) / span));
    return (plays * span) / loop;
}

/**
 * What a video layer shows at loop time t, in seconds into the file:
 *   loop       the section, played forward and started again (a cut);
 *   bounce     the section forward, then backward;
 *   crossfade  a seamless loop: the section's last `fade` seconds are laid
 *              over its first ones, fading out while they fade in. The pass
 *              then lasts the section minus the fade, and its last frame
 *              leads into its first.
 * If the layer has NLE timeline segments, the active segment's start and
 * clipOffset shift the time origin so moving or cutting a clip on the
 * timeline keeps its media frames aligned.
 */
export function layerClipTimes(layer, duration, t, loop) {
    if (!(duration > 0)) return { head: 0, tail: null, xfade: 0, optFlow: 0, rest: 0 };
    const { inP, length } = layerSection(layer, duration);
    const hasSpeedCurve = hasKeyframes(layer, 'speed');
    const speed = hasSpeedCurve ? Math.max(0.02, Number(layer.speed) || 1) : layerEffectiveSpeed(layer, duration, loop);
    // Never the very end: a seek there shows nothing new on some browsers.
    const end = duration - 1 / 120;
    const at = (x) => Math.max(0, Math.min(x, end));
    const offset = Number(layer.offset) || 0;
    const span = Math.max(1e-4, layerSpan(layer, length));
    const isRev = Boolean(layer.reverse);
    const flipIfRev = (val) => {
        if (!isRev) return val;
        const r = span - val;
        return r >= span ? 0 : Math.max(0, r);
    };

    let advancedPhase = 0;
    if (hasLayerTimelineEdits(layer, loop)) {
        const tState = layerTemporalState(layer, t, loop);
        if (tState.primary && tState.secondary && tState.crossfadeMix > 0) {
            const phaseA = (hasSpeedCurve ? integrateLayerSpeed(layer, tState.primary.start, Math.max(tState.primary.start, t), speed) : Math.max(0, t - tState.primary.start) * speed)
                + (Number(tState.primary.clipOffset) || 0);
            const phaseB = (hasSpeedCurve ? integrateLayerSpeed(layer, tState.secondary.start, Math.max(tState.secondary.start, t), speed) : Math.max(0, t - tState.secondary.start) * speed)
                + (Number(tState.secondary.clipOffset) || 0);
            let xA = (offset + phaseA) % span;
            if (xA < 0) xA += span;
            let xB = (offset + phaseB) % span;
            if (xB < 0) xB += span;
            xA = flipIfRev(xA);
            xB = flipIfRev(xB);
            const mapX = (val) => (layer.mode === 'bounce' ? at(inP + (val <= length ? val : span - val)) : at(inP + val));
            const headT = mapX(xA);
            const tailT = mapX(xB);
            return { head: headT, tail: tailT, xfade: tState.crossfadeMix, optFlow: 0, rest: tailT };
        }
        const seg = tState.primary;
        if (seg) {
            advancedPhase = (hasSpeedCurve ? integrateLayerSpeed(layer, seg.start, Math.max(seg.start, t), speed) : Math.max(0, t - seg.start) * speed)
                + (Number(seg.clipOffset) || 0);
        } else {
            advancedPhase = hasSpeedCurve ? integrateLayerSpeed(layer, 0, Math.max(0, t), speed) : t * speed;
        }
    } else {
        advancedPhase = hasSpeedCurve ? integrateLayerSpeed(layer, 0, Math.max(0, t), speed) : t * speed;
    }

    let x = (offset + advancedPhase) % span;
    if (x < 0) x += span;
    x = flipIfRev(x);

    let res;
    if (layer.mode === 'bounce') {
        res = { head: at(inP + (x <= length ? x : span - x)), tail: null, xfade: 0, optFlow: 0, rest: 0 };
    } else if (layer.mode === 'crossfade') {
        const fade = layerFade(layer, length);
        const rest = at(inP + span);
        if (x < fade) {
            const w = 1 - x / fade;
            const seamFlow = (layer.loopMorph || layer.opticalFlow)
                ? Math.max(0.05, Math.min(1.5, Number(layer.opticalFlowStrength ?? 0.85)))
                : 0;
            res = { head: at(inP + x), tail: at(inP + span + x), xfade: w * w * (3 - 2 * w), optFlow: seamFlow, rest };
        } else {
            res = { head: at(inP + x), tail: null, xfade: 0, optFlow: 0, rest };
        }
    } else {
        res = { head: at(inP + x), tail: null, xfade: 0, optFlow: 0, rest: 0 };
    }

    // Optional GPU Optical Flow Sub-Frame Interpolation for silky Slow-Motion / Speed Ramp
    if (layer.opticalFlow && res.tail === null) {
        const srcFps = Math.max(12, Math.min(240, Number(layer.sourceFps) || 30));
        const rel = Math.max(0, res.head - inP);
        const exactFrame = rel * srcFps;
        const floorFrame = Math.floor(exactFrame);
        const subMix = exactFrame - floorFrame;
        const frameA = at(inP + floorFrame / srcFps);
        const nextCandidate = inP + (floorFrame + 1) / srcFps;
        const frameB = nextCandidate <= inP + length ? at(nextCandidate) : frameA;
        if (subMix > 0.015 && subMix < 0.985 && Math.abs(frameB - frameA) > 1e-4) {
            return {
                head: frameA,
                tail: frameB,
                xfade: subMix,
                optFlow: Math.max(0.05, Math.min(1.5, Number(layer.opticalFlowStrength ?? 0.85))),
                rest: frameB,
            };
        }
    }
    return res;
}

/** Where a layer's clip is at loop time t (the frame shown). */
export function layerClipTime(layer, duration, t, loop) {
    return layerClipTimes(layer, duration, t, loop).head;
}

// Size of a picture source, and whether it changes from frame to frame
// (videos, canvases) or not (images, bitmaps: uploaded once).
function sourceInfo(el) {
    if (typeof VideoFrame !== 'undefined' && el instanceof VideoFrame) return { w: el.displayWidth, h: el.displayHeight, still: false };
    if (typeof HTMLVideoElement !== 'undefined' && el instanceof HTMLVideoElement) {
        return { w: el.videoWidth, h: el.videoHeight, still: false, notReady: el.readyState < 2 };
    }
    if (typeof HTMLImageElement !== 'undefined' && el instanceof HTMLImageElement) return { w: el.naturalWidth, h: el.naturalHeight, still: true };
    if (typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap) return { w: el.width, h: el.height, still: true };
    if (el && el._kaonaStillCanvas) return { w: el.width, h: el.height, still: true };
    return { w: el.width, h: el.height, still: false };
}

function drawTitleRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

/**
 * Renders a Solid / Typographic Title layer (`layer.kind === 'solid'`) onto a 2D
 * canvas (OffscreenCanvas in workers, HTMLCanvasElement in DOM) so that both
 * live preview and 4K MP4 / WebM Alpha export render crisp typography, strokes,
 * neon glows, gradient fills, pill badges, and kinetic animations.
 */
export function renderSolidTitleCanvas(layer, width, height, cacheEntry, t = 0, loop = 12) {
    const bgHex = layer.bgColor || layer.colorHex || '#1a102b';
    const rawFs = Number(layer.fontSize ?? 0.08);
    const titleAnim = layer.titleAnim || 'none';
    const isAnimated = Boolean(titleAnim && titleAnim !== 'none');

    const key = [
        width,
        height,
        bgHex,
        layer.bgOpacity ?? 0.5,
        layer.text || '',
        layer.subtext || '',
        layer.textColor || '#ffffff',
        layer.textGradientEnabled ? (layer.textColor2 || '#bdabe8') : '',
        layer.textGradientAngle ?? 90,
        layer.fontFamily || 'sans-serif',
        rawFs,
        layer.fontWeight || '700',
        layer.italic ? 'i' : 'n',
        layer.uppercase ? 'U' : 'n',
        layer.letterSpacing ?? 0.04,
        layer.lineHeight ?? 1.18,
        layer.textAlign || 'center',
        layer.textShadow ?? 0.5,
        layer.textStrokeWidth ?? 0,
        layer.textStrokeColor || '#000000',
        layer.textGlow ?? 0,
        layer.textGlowColor || '#bdabe8',
        layer.textPillEnabled ? `${layer.textPillColor || '#090514'}:${layer.textPillOpacity ?? 0.85}:${layer.textPillRadius ?? 18}` : '',
        isAnimated ? `${titleAnim}:${Number(t || 0).toFixed(3)}:${Number(layer.titleAnimDur ?? 0.65)}` : 'static',
    ].join('|');

    if (!isAnimated && cacheEntry && cacheEntry.key === key && cacheEntry.canvas) {
        return cacheEntry;
    }

    let canvas = cacheEntry?.canvas;
    if (!canvas) {
        if (typeof OffscreenCanvas !== 'undefined') {
            canvas = new OffscreenCanvas(width, height);
        } else if (typeof document !== 'undefined') {
            canvas = document.createElement('canvas');
        } else {
            return null;
        }
    }
    canvas._kaonaStillCanvas = !isAnimated;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, width, height);

    const bgOpacity = Math.min(1, Math.max(0, Number(layer.bgOpacity ?? 0.5)));
    if (bgOpacity > 0.001) {
        const [r, g, b] = hexToRgb(bgHex);
        ctx.fillStyle = `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${bgOpacity})`;
        ctx.fillRect(0, 0, width, height);
    }

    const scale = height / 1080;
    const rawMain = String(layer.text ?? '').trim();
    const rawSub = String(layer.subtext ?? '').trim();
    const mainText = layer.uppercase ? rawMain.toUpperCase() : rawMain;
    const subText = layer.uppercase ? rawSub.toUpperCase() : rawSub;
    const align = layer.textAlign || 'center';
    const fontFamily = layer.fontFamily || 'Inter, system-ui, sans-serif';
    const fontWeight = layer.fontWeight || '700';
    const fontStylePrefix = layer.italic ? 'italic ' : '';
    const basePxAt1080 = rawFs > 0 && rawFs <= 2 ? rawFs * 1080 : (rawFs > 2 ? rawFs : 86);
    const fontSize = Math.max(12, basePxAt1080) * scale;
    const subSize = Math.max(10, fontSize * 0.42);
    const shadow = Math.min(1, Math.max(0, Number(layer.textShadow ?? 0.5)));
    const strokeW = Math.max(0, Number(layer.textStrokeWidth ?? 0)) * scale;
    const strokeCol = layer.textStrokeColor || '#000000';
    const glowAmt = Math.min(1, Math.max(0, Number(layer.textGlow ?? 0)));
    const glowCol = layer.textGlowColor || layer.textColor || '#bdabe8';
    const lineHeightMult = Math.max(0.8, Math.min(2.4, Number(layer.lineHeight ?? 1.18)));

    // Kinetic animation evaluation over the active segment [segStart, segEnd]
    let animScale = 1;
    let animOffsetY = 0;
    let animAlpha = 1;
    let extraTracking = 0;
    let typeRatio = 1;
    let glitchShift = 0;
    if (isAnimated) {
        const segStart = Number(layer.timelineStart ?? 0);
        const segEnd = Number(layer.timelineEnd ?? loop) || loop;
        const span = Math.max(0.1, segEnd - segStart);
        const dur = Math.min(span * 0.45, Math.max(0.15, Number(layer.titleAnimDur ?? 0.65)));
        const localT = Math.max(0, t - segStart);
        const remT = Math.max(0, segEnd - t);
        const pIn = Math.min(1, localT / dur);
        const pOut = Math.min(1, remT / Math.min(dur, 0.45));
        const easeIn = pIn * pIn * (3 - 2 * pIn);
        const easeEnv = Math.min(easeIn, pOut * pOut * (3 - 2 * pOut));

        if (titleAnim === 'popBounce') {
            const bounce = pIn < 1 ? 1 + Math.sin(pIn * Math.PI) * 0.16 : 1;
            animScale = (0.68 + 0.32 * easeEnv) * bounce;
            animAlpha = easeEnv;
        } else if (titleAnim === 'slideUp') {
            animOffsetY = (1 - easeEnv) * 44 * scale;
            animAlpha = easeEnv;
        } else if (titleAnim === 'typewriter') {
            typeRatio = Math.min(1, localT / Math.max(0.25, dur * 1.4));
            animAlpha = Math.min(1, pOut * 2);
        } else if (titleAnim === 'trackingExpand') {
            extraTracking = (1 - easeIn) * 0.28;
            animAlpha = easeEnv;
        } else if (titleAnim === 'blurReveal') {
            animScale = 1.06 - 0.06 * easeEnv;
            animAlpha = easeEnv;
        } else if (titleAnim === 'glitchIn') {
            glitchShift = pIn < 0.85 ? (1 - pIn) * Math.sin(t * 67) * 14 * scale : 0;
            animAlpha = pIn < 0.12 ? 0.35 : Math.min(1, pOut * 2);
        }
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, animAlpha));
    const anchorX = align === 'left' ? width * 0.08 : align === 'right' ? width * 0.92 : width * 0.5;
    const centerY = height * 0.5 + animOffsetY;
    ctx.translate(anchorX, centerY);
    ctx.scale(animScale, animScale);
    ctx.translate(-anchorX, -centerY);

    ctx.textAlign = align;
    ctx.textBaseline = 'middle';

    const effectiveSpacing = (Number(layer.letterSpacing ?? 0.04) + extraTracking) * fontSize;
    if ('letterSpacing' in ctx) {
        ctx.letterSpacing = `${effectiveSpacing.toFixed(1)}px`;
    }

    const buildFillStyle = (yTop, yBottom) => {
        if (layer.textGradientEnabled) {
            const angRad = ((Number(layer.textGradientAngle ?? 90) * Math.PI) / 180);
            const rSpan = Math.max(24, (yBottom - yTop) * 0.75);
            const cx = anchorX;
            const cy = 0.5 * (yTop + yBottom);
            const grad = ctx.createLinearGradient(
                cx - Math.cos(angRad) * rSpan,
                cy - Math.sin(angRad) * rSpan,
                cx + Math.cos(angRad) * rSpan,
                cy + Math.sin(angRad) * rSpan,
            );
            grad.addColorStop(0, layer.textColor || '#ffffff');
            grad.addColorStop(1, layer.textColor2 || '#bdabe8');
            return grad;
        }
        return layer.textColor || '#ffffff';
    };

    const drawStyledLine = (txt, x, y, fSize, isSub = false) => {
        if (!txt) return;
        const shown = typeRatio < 0.999 ? txt.slice(0, Math.max(1, Math.ceil(txt.length * typeRatio))) : txt;

        // 1. Optional tight Pill background behind line
        if (layer.textPillEnabled && !isSub) {
            const m = ctx.measureText(shown);
            const tw = m.width;
            const padX = 24 * scale;
            const padY = fSize * 0.18;
            const boxW = tw + padX * 2;
            const boxH = fSize + padY * 2;
            const boxX = align === 'left' ? x - padX : align === 'right' ? x - tw - padX : x - boxW * 0.5;
            const [pr, pg, pb] = hexToRgb(layer.textPillColor || '#090514');
            const pAlpha = Math.max(0, Math.min(1, Number(layer.textPillOpacity ?? 0.85)));
            ctx.save();
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.fillStyle = `rgba(${Math.round(pr * 255)}, ${Math.round(pg * 255)}, ${Math.round(pb * 255)}, ${pAlpha})`;
            drawTitleRoundedRect(ctx, boxX, y - boxH * 0.5, boxW, boxH, Number(layer.textPillRadius ?? 18) * scale);
            ctx.fill();
            ctx.restore();
        }

        // 2. Glitch RGB split if active
        if (Math.abs(glitchShift) > 0.5) {
            ctx.save();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
            ctx.fillText(shown, x - glitchShift, y);
            ctx.fillStyle = 'rgba(244, 114, 182, 0.78)';
            ctx.fillText(shown, x + glitchShift, y);
            ctx.restore();
        }

        // 3. Optional outer Neon Glow
        if (glowAmt > 0.01) {
            ctx.save();
            ctx.shadowColor = glowCol;
            ctx.shadowBlur = 34 * scale * glowAmt;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
            ctx.fillStyle = glowCol;
            ctx.globalAlpha *= Math.min(1, glowAmt * 0.9);
            ctx.fillText(shown, x, y);
            ctx.restore();
        }

        // 4. Drop shadow + Stroke behind fill
        ctx.save();
        if (shadow > 0.01) {
            ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.95, shadow)})`;
            ctx.shadowBlur = 24 * scale * shadow;
            ctx.shadowOffsetY = 4 * scale * shadow;
        } else {
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
        }

        if (strokeW > 0.15) {
            ctx.lineJoin = 'round';
            ctx.miterLimit = 2;
            ctx.lineWidth = strokeW * 2 * (isSub ? 0.65 : 1);
            ctx.strokeStyle = strokeCol;
            ctx.strokeText(shown, x, y);
            // Avoid double shadow under fill when stroke already cast shadow
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
        }

        ctx.fillStyle = buildFillStyle(y - fSize * 0.6, y + fSize * 0.6);
        ctx.fillText(shown, x, y);
        ctx.restore();
    };

    if (mainText) {
        ctx.font = `${fontStylePrefix}${fontWeight} ${Math.round(fontSize)}px ${fontFamily}`;
        const lines = mainText.split('\n');
        const lineHeight = fontSize * lineHeightMult;
        const blockHeight = (lines.length - 1) * lineHeight + (subText ? subSize * 1.8 : 0);
        const startY = centerY - blockHeight / 2;
        lines.forEach((line, idx) => {
            drawStyledLine(line, anchorX, startY + idx * lineHeight, fontSize, false);
        });
        if (subText) {
            ctx.font = `${fontStylePrefix}500 ${Math.round(subSize)}px ${fontFamily}`;
            ctx.globalAlpha *= 0.85;
            drawStyledLine(subText, anchorX, startY + lines.length * lineHeight + subSize * 0.4, subSize, true);
        }
    } else if (subText) {
        ctx.font = `${fontStylePrefix}500 ${Math.round(subSize)}px ${fontFamily}`;
        drawStyledLine(subText, anchorX, centerY, subSize, true);
    }

    ctx.restore();
    return { key, canvas };
}

export function createEngine(canvas, options = {}) {
    const gl = canvas.getContext('webgl2', {
        alpha: options.alpha !== false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        // The export reads the drawing buffer back as a video frame.
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
        desynchronized: false,
    });
    if (!gl) return null;

    // options.halfFloat === false: 8-bit working textures, half the memory
    // traffic (the export uses them when no effect needs the precision).
    const half = options.halfFloat !== false && !!gl.getExtension('EXT_color_buffer_float');
    const INTERNAL = half ? gl.RGBA16F : gl.RGBA8;
    const TYPE = half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

    const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            const log = gl.getShaderInfoLog(s);
            gl.deleteShader(s);
            throw new Error(`Shader: ${log}`);
        }
        return s;
    };
    const vert = compile(gl.VERTEX_SHADER, VERT);
    const program = (fragSrc) => {
        const p = gl.createProgram();
        gl.attachShader(p, vert);
        gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragSrc));
        gl.bindAttribLocation(p, 0, 'a_pos');
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program: ${gl.getProgramInfoLog(p)}`);
        const loc = {};
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
            const name = gl.getActiveUniform(p, i).name;
            loc[name] = gl.getUniformLocation(p, name);
        }
        return { p, loc };
    };

    const progs = {
        layer: program(LAYER_FRAG),
        present: program(PRESENT_FRAG),
        clear: program(CLEAR_FRAG),
        down: program(DOWN_FRAG),
        gauss: program(GAUSS_FRAG),
        combine: program(COMBINE_FRAG),
        mask: program(MASK_FRAG),
        transition: program(TRANSITION_FRAG),
        applyMatte: program(APPLY_MATTE_FRAG),
        dof: program(DOF_FRAG),
    };
    const effectProgs = {};
    const effectProgram = (type) => {
        if (!effectProgs[type]) effectProgs[type] = program(`${COMMON}${EFFECT_BY_TYPE[type].glsl}${EFFECT_MAIN}`);
        return effectProgs[type];
    };

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const makeTarget = (w, h, wrap = gl.MIRRORED_REPEAT) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, INTERNAL, w, h, 0, gl.RGBA, TYPE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fb, w, h };
    };
    const freeTarget = (t) => {
        if (!t) return;
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
    };

    let width = 0;
    let height = 0;
    let ping = null;
    let pong = null;
    let solo = null; // [a, b]: a layer drawn alone, through its own effects
    const history = new Map(); // effect id (+ @layer id) -> target
    const temps = new Map(); // blur chain targets, by name
    const sourceTex = new Map(); // layer id -> { tex, w, h, still }
    const titleCache = new Map(); // layer id -> { key, canvas }
    const lyricsCache = new Map(); // layer id -> { canvas, active }
    const detectCache = new Map(); // layer id -> { canvas, state } (calque Détection)
    let detectRead = null; // { tex, fb, w, h }: grille RGBA8 relue par le calque Détection
    const matteCache = new Map(); // layer id -> { workCanvas, outCanvas, roto, combinedCanvas }
    const depthTexCache = new Map(); // layer id -> { key, tex }
    const echoCache = new Map(); // layer id -> Array<{ t, target }>
    const model3dMeshes = new Map(); // layer id -> parsed .glb/.obj triangle soup
    let model3dRenderer = null;
    const lutCache = new Map(); // fx id -> { b64, tex }
    const audioTexMap = new Map(); // source key -> WebGLTexture (256x2 RGBA8)
    let defaultAudioTex = null;
    let frame = 0;
    let clock = { t: 0, loop: 1, audioBands: null };

    const ensureAudioVisTexture = (sourceKey, bytes) => {
        if (!bytes || bytes.byteLength < AUDIO_TEX_WIDTH * AUDIO_TEX_HEIGHT * 4) {
            if (!defaultAudioTex) {
                defaultAudioTex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, defaultAudioTex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                const empty = new Uint8Array(AUDIO_TEX_WIDTH * AUDIO_TEX_HEIGHT * 4);
                for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
                    const o1 = (AUDIO_TEX_WIDTH + x) * 4;
                    empty[o1] = 128; empty[o1 + 1] = 128; empty[o1 + 2] = 128; empty[o1 + 3] = 255;
                }
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, AUDIO_TEX_WIDTH, AUDIO_TEX_HEIGHT, 0, gl.RGBA, gl.UNSIGNED_BYTE, empty);
            }
            return defaultAudioTex;
        }
        let tex = audioTexMap.get(sourceKey);
        if (!tex) {
            tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, AUDIO_TEX_WIDTH, AUDIO_TEX_HEIGHT, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
            audioTexMap.set(sourceKey, tex);
        } else {
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AUDIO_TEX_WIDTH, AUDIO_TEX_HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        }
        return tex;
    };

    const getLutTexture = (fx) => {
        const b64 = fx?.lutData?.dataB64;
        if (!b64) return null;
        let entry = lutCache.get(fx.id);
        if (entry && entry.b64 === b64) return entry.tex;
        const bytes = base64ToUint8(b64);
        const N = CANONICAL_LUT_SIZE; // 16
        if (!bytes || bytes.byteLength < N * N * N * 4) return null;
        const tex = entry?.tex || gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N * N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        entry = { b64, tex };
        lutCache.set(fx.id, entry);
        return tex;
    };

    const setSize = (w, h) => {
        if (gl.isContextLost()) return;
        w = Math.max(16, Math.round(w));
        h = Math.max(16, Math.round(h));
        if (w === width && h === height) return;
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        freeTarget(ping);
        freeTarget(pong);
        ping = makeTarget(w, h);
        pong = makeTarget(w, h);
        if (solo) solo.forEach(freeTarget);
        solo = null;
        for (const t of history.values()) freeTarget(t);
        history.clear();
        for (const t of temps.values()) freeTarget(t);
        temps.clear();
    };

    const tempTarget = (name, w, h) => {
        let t = temps.get(name);
        if (!t || t.w !== w || t.h !== h) {
            freeTarget(t);
            t = makeTarget(w, h, gl.CLAMP_TO_EDGE);
            temps.set(name, t);
        }
        return t;
    };

    // Uploads the current picture of a source: a still once, anything that
    // moves every frame.
    const upload = (id, el, cacheSubKey = null) => {
        const info = sourceInfo(el);
        if (!info.w || !info.h) return null;
        let s = sourceTex.get(id);
        if (!s) {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            // Mipmapped: a 4K clip in a smaller frame is read from a level
            // near its size instead of shimmering (see LAYER_FRAG).
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            s = { tex, w: 0, h: 0, image: null, subKey: null, videoEl: null, videoTime: -1 };
            sourceTex.set(id, s);
        }
        if (info.still && s.image === el && (!cacheSubKey || s.subKey === cacheSubKey)) return s;
        if (info.notReady) return s.w ? s : null;
        const isVideoEl = typeof HTMLVideoElement !== 'undefined' && el instanceof HTMLVideoElement;
        if (isVideoEl && s.videoEl === el && s.w === info.w && s.h === info.h && Math.abs((el.currentTime || 0) - s.videoTime) < 1e-5) {
            return s;
        }
        gl.bindTexture(gl.TEXTURE_2D, s.tex);
        // Same size as last frame: written into the texture it has, rather
        // than reallocated (a 4K video otherwise reallocates 33 MB a frame).
        if (s.w === info.w && s.h === info.h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, el);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
        gl.generateMipmap(gl.TEXTURE_2D);
        s.w = info.w;
        s.h = info.h;
        s.image = info.still ? el : null;
        s.subKey = cacheSubKey;
        s.videoEl = isVideoEl ? el : null;
        s.videoTime = isVideoEl ? (el.currentTime || 0) : -1;
        return s;
    };

    // Calque Détection : l'image des calques en dessous, réduite à une grille de
    // DETECTION_GRID colonnes et relue en luminance (y vers le bas).
    const readDetectionGrid = (fromTex) => {
        const gw = DETECTION_GRID;
        const gh = Math.max(8, Math.min(64, Math.round((gw * height) / Math.max(1, width))));
        let tex = fromTex;
        let w = width;
        let h = height;
        let level = 0;
        while (w > gw * 4 || h > gh * 4) {
            const nw = Math.max(gw, Math.ceil(w / 4));
            const nh = Math.max(gh, Math.ceil(h / 4));
            const t = tempTarget(`detect${level++}`, nw, nh);
            const srcW = w;
            const srcH = h;
            draw(progs.down, t, (L) => {
                bindTex(0, tex, L.u_tex);
                gl.uniform2f(L.u_texel, 1 / srcW, 1 / srcH);
                gl.uniform1f(L.u_pre, 0);
            });
            tex = t.tex;
            w = nw;
            h = nh;
        }
        if (!detectRead || detectRead.w !== gw || detectRead.h !== gh) {
            if (detectRead) freeTarget(detectRead);
            const rt = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, rt);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gw, gh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            const rfb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, rfb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rt, 0);
            detectRead = { tex: rt, fb: rfb, w: gw, h: gh, bytes: new Uint8Array(gw * gh * 4) };
        }
        const lastW = w;
        const lastH = h;
        draw(progs.down, detectRead, (L) => {
            bindTex(0, tex, L.u_tex);
            gl.uniform2f(L.u_texel, 0.5 / lastW, 0.5 / lastH);
            gl.uniform1f(L.u_pre, 0);
        });
        gl.bindFramebuffer(gl.FRAMEBUFFER, detectRead.fb);
        gl.readPixels(0, 0, gw, gh, gl.RGBA, gl.UNSIGNED_BYTE, detectRead.bytes);
        return { luma: lumaFromRgba(detectRead.bytes, gw, gh, { flipY: true }), gw, gh };
    };

    const draw = (prog, target, setup) => {
        gl.useProgram(prog.p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
        gl.viewport(0, 0, target ? target.w : width, target ? target.h : height);
        const L = prog.loc;
        if (L.u_res) gl.uniform2f(L.u_res, width, height);
        if (L.u_frame) gl.uniform1f(L.u_frame, frame);
        if (L.u_time) gl.uniform1f(L.u_time, clock.t);
        if (L.u_loop) gl.uniform1f(L.u_loop, clock.loop);
        if (L.u_audio) gl.uniform1f(L.u_audio, clock.audioBands?.rms || 0);
        if (L.u_audioBands) {
            const b = clock.audioBands;
            gl.uniform4f(L.u_audioBands, b?.sub || 0, b?.bass || 0, b?.mids || 0, b?.highs || 0);
        }
        setup(L);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const bindTex = (unit, tex, loc) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        if (loc) gl.uniform1i(loc, unit);
    };

    // A blurred copy of `tex`. Radii are in pixels of a 1080-line frame.
    const blurred = (tex, radius, maxRadius, prefilter) => {
        const scale = height / 1080;
        const r = Math.max(0, radius * scale);
        const m = Math.max(r, maxRadius * scale);
        let d = 1;
        while (m / d > 10 && d < 64) d *= 2;
        let w = width;
        let h = height;
        let pre = prefilter;
        const down = (name, tw, th, texel) => {
            const t = tempTarget(name, tw, th);
            draw(progs.down, t, (L) => {
                bindTex(0, tex, L.u_tex);
                gl.uniform2f(L.u_texel, texel[0], texel[1]);
                gl.uniform1f(L.u_pre, pre ? 1 : 0);
                gl.uniform1f(L.u_threshold, pre ? pre.threshold : 1);
                gl.uniform1f(L.u_knee, pre ? Math.max(1e-3, pre.knee) : 0.1);
            });
            tex = t.tex;
            pre = null;
        };
        if (d === 1 && pre) down('pre', w, h, [0, 0]);
        for (let s = 2; s <= d; s *= 2) {
            const tw = Math.max(1, Math.ceil(width / s));
            const th = Math.max(1, Math.ceil(height / s));
            down(`down${s}`, tw, th, [1 / w, 1 / h]);
            w = tw;
            h = th;
        }
        const rl = r / d;
        if (rl < 0.35) return tex;
        const A = tempTarget(`gA${d}`, w, h);
        const B = tempTarget(`gB${d}`, w, h);
        draw(progs.gauss, B, (L) => {
            bindTex(0, tex, L.u_tex);
            gl.uniform2f(L.u_dir, 1 / w, 0);
            gl.uniform1f(L.u_radius, rl);
        });
        draw(progs.gauss, A, (L) => {
            bindTex(0, B.tex, L.u_tex);
            gl.uniform2f(L.u_dir, 0, 1 / h);
            gl.uniform1f(L.u_radius, rl);
        });
        return A.tex;
    };

    const glowChain = (tex, prefilter, spread, levels = 7) => {
        const mips = [];
        let w = width;
        let h = height;
        let pre = prefilter;
        for (let k = 1; k <= levels; k++) {
            const tw = Math.max(1, Math.ceil(width / 2 ** k));
            const th = Math.max(1, Math.ceil(height / 2 ** k));
            const t = tempTarget(`glow${k}`, tw, th);
            const srcTex = tex;
            draw(progs.down, t, (L) => {
                bindTex(0, srcTex, L.u_tex);
                gl.uniform2f(L.u_texel, 1 / w, 1 / h);
                gl.uniform1f(L.u_pre, pre ? 1 : 0);
                gl.uniform1f(L.u_threshold, pre ? pre.threshold : 1);
                gl.uniform1f(L.u_knee, pre ? Math.max(1e-3, pre.knee) : 0.1);
            });
            pre = null;
            const b = tempTarget(`glowB${k}`, tw, th);
            draw(progs.gauss, b, (L) => {
                bindTex(0, t.tex, L.u_tex);
                gl.uniform2f(L.u_dir, 1 / tw, 0);
                gl.uniform1f(L.u_radius, 2.5);
            });
            draw(progs.gauss, t, (L) => {
                bindTex(0, b.tex, L.u_tex);
                gl.uniform2f(L.u_dir, 0, 1 / th);
                gl.uniform1f(L.u_radius, 2.5);
            });
            mips.push(t);
            tex = t.tex;
            w = tw;
            h = th;
        }
        let acc = mips[mips.length - 1].tex;
        for (let k = mips.length - 2; k >= 0; k--) {
            const fine = mips[k];
            const out = tempTarget(`glowUp${k}`, fine.w, fine.h);
            const coarse = acc;
            draw(progs.combine, out, (L) => {
                bindTex(0, fine.tex, L.u_tex);
                bindTex(1, coarse, L.u_prev);
                gl.uniform1f(L.u_spread, spread);
            });
            acc = out.tex;
        }
        return acc;
    };

    /**
     * Renders the project at loop time t. `sources` maps a layer id to its
     * picture (<video>, <img>, canvas, ImageBitmap, VideoFrame); a layer
     * without one is skipped. A cross-faded layer also reads `<id>#b`, the
     * frame fading out, weighted by options.xfade (layer id -> 0..1).
     * options.bypass: the layers alone, no effect.
     * options.audioBands: { sub, bass, mids, highs, rms } for audio-reactive shaders.
     */
    const render = (project, t, sources, options = {}) => {
        if (!ping || gl.isContextLost()) return;
        frame += 1;
        const loop = project.loop;
        const audioBands = options.audioBands || null;
        clock = { t, loop: Math.max(0.001, loop), audioBands };
        let src = ping;
        let dst = pong;
        const swap = () => {
            const x = src;
            src = dst;
            dst = x;
        };

        const isTransparentBg = Boolean(options.transparentBg ?? project?.transparentBg);
        const bg = hexToRgb(project.background);
        draw(progs.clear, src, (L) => {
            gl.uniform3f(L.u_color, isTransparentBg ? 0 : bg[0], isTransparentBg ? 0 : bg[1], isTransparentBg ? 0 : bg[2]);
            if (L.u_clearAlpha) gl.uniform1f(L.u_clearAlpha, isTransparentBg ? 0 : 1);
        });

        const step = options.dt > 0 ? Math.min(15, options.dt * 60) : 1;
        // Filter active effects at time t (temporal envelopes + audio reactivity)
        const activeEffects = [];
        if (!options.bypass) {
            for (const fx of project.effects) {
                if (!fx.enabled || !EFFECT_BY_TYPE[fx.type]) continue;
                const def = EFFECT_BY_TYPE[fx.type];
                const resolved = resolveEffectAtTime(fx, def, t, loop, audioBands);
                if (resolved.active && resolved.mix > 0) {
                    activeEffects.push({ fx, def, resolved });
                }
            }
        }

        const live = new Set();
        const applyEffect = (entry, from, to, key, alphaMode) => {
            const { fx, def, resolved } = entry;
            const prog = effectProgram(fx.type);
            const phase = (2 * Math.PI * t) / effectivePeriod(fx.period, loop);
            const effectiveParams = def.perFrame ? paramsForStep(def, resolved.params, step) : resolved.params;
            const { nums, cols } = splitParams(def, effectiveParams);
            const params = resolved.params;
            let past = null;
            if (def.feedback) {
                live.add(key);
                past = history.get(key);
                if (!past) {
                    past = makeTarget(width, height);
                    history.set(key, past);
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fb);
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, past.fb);
                    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
                }
            }
            let blurTex = null;
            if (def.glow) blurTex = glowChain(from.tex, def.glow.prefilter(params), def.glow.spread(params));
            else if (def.blur) {
                blurTex = blurred(from.tex, def.blur.radius(params, phase), def.blur.max(params), def.blur.prefilter ? def.blur.prefilter(params) : null);
            }
            const lutTex = getLutTexture(fx);
            const mask = fx.mask;
            const maskShapeIdx = mask && mask.enabled !== false && mask.shape && mask.shape !== 'off'
                ? ({ ellipse: 1, linear: 2, band: 3, luma: 4 }[mask.shape] || 0)
                : 0;
            const fxDest = maskShapeIdx > 0 ? tempTarget('maskWet', width, height) : to;

            if (def.custom === 'kaona-film') {
                // Effet multipasse (pyramides, LUT 3D) : le moteur film dessine directement dans la cible.
                runCreateFilmEffect(gl, { type: fx.type, params, mix: resolved.mix, from, to: fxDest, width, height, time: clock.t, vao });
            } else {
                draw(prog, fxDest, (L) => {
                    bindTex(0, from.tex, L.u_tex);
                    bindTex(1, past ? past.tex : from.tex, L.u_prev);
                    bindTex(2, blurTex || from.tex, L.u_blur);
                    if (L.u_lut) bindTex(3, lutTex || from.tex, L.u_lut);
                    if (L.u_hasLut) gl.uniform1f(L.u_hasLut, lutTex ? 1 : 0);
                    gl.uniform1f(L.u_phase, phase);
                    if (L.u_mix) gl.uniform1f(L.u_mix, resolved.mix);
                    if (L.u_alphaMode) gl.uniform1i(L.u_alphaMode, alphaMode);
                    nums.forEach((v, i) => L[`u_p${i}`] && gl.uniform1f(L[`u_p${i}`], v));
                    cols.forEach((c, i) => L[`u_c${i}`] && gl.uniform3f(L[`u_c${i}`], ...hexToRgb(c)));
                });
            }

            if (maskShapeIdx > 0) {
                draw(progs.mask, to, (L) => {
                    bindTex(0, fxDest.tex, L.u_tex);
                    bindTex(1, from.tex, L.u_dry);
                    gl.uniform1i(L.u_maskShape, maskShapeIdx);
                    gl.uniform2f(L.u_maskCenter, Number(mask.x ?? 0), Number(mask.y ?? 0));
                    gl.uniform2f(L.u_maskRadius, Number(mask.radiusX ?? 0.65), Number(mask.radiusY ?? 0.65));
                    gl.uniform1f(L.u_maskFeather, Number(mask.feather ?? 0.35));
                    gl.uniform1f(L.u_maskAngle, ((Number(mask.angle ?? 0)) * Math.PI) / 180);
                    gl.uniform1f(L.u_maskInvert, mask.invert ? 1 : 0);
                    gl.uniform2f(L.u_maskLuma, Number(mask.lumaMin ?? 0.5), Number(mask.lumaMax ?? 1.0));
                });
            }

            if (past) {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, to.fb);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, past.fb);
                gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            }
        };

        const camState = resolveCameraAtTime(project.camera, t, loop, audioBands);
        const resolveVisBytes = (sourceKey) => {
            const vd = options.visualizerData;
            if (!vd) return null;
            if (vd instanceof Uint8Array) return vd;
            if (vd instanceof Map) return vd.get(sourceKey) || vd.get('master') || null;
            if (typeof vd === 'object') {
                const hit = vd.byTrack?.[sourceKey] || vd[sourceKey] || vd.master || null;
                return hit?.bytes instanceof Uint8Array ? hit.bytes : hit;
            }
            return null;
        };

        const layersList = Array.isArray(project.layers) ? project.layers : [];
        const stageAspect = width / Math.max(1, height);
        const clipTimesMap = { ...(options.clipTimes || {}) };
        const srcAspectsMap = {};
        for (const l of layersList) {
            if (!l) continue;
            const el = sources.get(l.id);
            if (el) {
                const inf = sourceInfo(el);
                if (inf.w > 0 && inf.h > 0) srcAspectsMap[l.id] = inf.w / inf.h;
                if (clipTimesMap[l.id] === undefined && typeof el.currentTime === 'number') {
                    clipTimesMap[l.id] = el.currentTime;
                }
            }
        }
        const layerResolveCtx = {
            layers: layersList,
            clipTimesMap,
            srcAspectsMap,
            stageAspect,
        };

        const consumedMatteIndices = new Set();
        for (let idx = 0; idx < layersList.length - 1; idx++) {
            const fillL = layersList[idx];
            if (fillL && isVisualLayerRendered(fillL, layersList) && getTrackMatteModeIndex(fillL.trackMatte) > 0) {
                const stencilL = layersList[idx + 1];
                if (stencilL && !stencilL.matteKeepVisible) {
                    consumedMatteIndices.add(idx + 1);
                }
            }
        }

        const prepareLayerContext = (layer, allowHiddenStencil = false) => {
            if (!layer || (!layer.visible && !allowHiddenStencil)) return null;
            const layerT = quantizeLayerTime(t, layer.posterizeFps, loop);
            const resolvedLayer = resolveLayerAtTime(layer, layerT, loop, audioBands, layerResolveCtx);
            if (!resolvedLayer.active || resolvedLayer.opacity <= 0) return null;
            const effectiveOpacity = resolvedLayer.opacity;
            const proj = projectLayerWithCamera25D(
                resolvedLayer,
                camState,
                resolvedLayer.zDepth ?? layer.zDepth ?? 0,
            );

            let tex = null;
            let tex2 = null;
            let xfade = 0;
            let optFlow = 0;
            let audioVisTex = null;
            let hasArtwork = 0;
            let srcAspect = width / Math.max(1, height);
            let shaderKind = 0; // 0: texture, 1: gradient, 2: pure solid, 3: GPU particles, 4: GPU generator, 5: visualizer
            const genModeIdx = layer.kind === 'generator' ? getGeneratorModeIndex(layer.generatorMode) : 0;
            const visModeIdx = layer.kind === 'visualizer' ? getVisualizerModeIndex(layer.visualizerMode) : 0;

            if (layer.kind === 'gradient') {
                shaderKind = 1;
            } else if (layer.kind === 'particles') {
                shaderKind = 3;
            } else if (layer.kind === 'generator') {
                shaderKind = 4;
                if (genModeIdx === 3) {
                    const kineticLayer = {
                        ...layer,
                        // Champs vides = aucun texte : plus de « KAONA CREATE » de repli, qui
                        // s'affichait sans qu'aucun calque ni champ ne permette de le retirer.
                        // Le canevas vide est tout de même envoyé (sinon u_src retomberait sur
                        // l'image de fond, lue comme du texte par le shader).
                        text: layer.text ?? '',
                        subtext: layer.subtext ?? '',
                        textColor: '#ffffff',
                        bgOpacity: 0,
                        textShadow: 0,
                        fontSize: layer.fontSize ?? 0.14,
                    };
                    const cached = renderSolidTitleCanvas(kineticLayer, width, height, titleCache.get(`${layer.id}:gen`));
                    if (cached) {
                        titleCache.set(`${layer.id}:gen`, cached);
                        const s = upload(`${layer.id}:gen`, cached.canvas, cached.key);
                        if (s) {
                            tex = s.tex;
                            srcAspect = s.w / s.h;
                        }
                    }
                }
            } else if (layer.kind === 'visualizer') {
                shaderKind = 5;
                const srcKey = layer.audioSource || 'master';
                audioVisTex = ensureAudioVisTexture(srcKey, resolveVisBytes(srcKey));
                const artEl = sources.get(layer.id);
                if (artEl) {
                    const sArt = upload(layer.id, artEl);
                    if (sArt) {
                        tex = sArt.tex;
                        srcAspect = sArt.w / sArt.h;
                        hasArtwork = 1;
                    }
                }
            } else if (layer.kind === 'lyrics') {
                const lyrRes = renderLyricsCanvas(layer, layerT, loop, width, height, audioBands, lyricsCache.get(layer.id));
                if (!lyrRes) return null;
                lyricsCache.set(layer.id, lyrRes);
                if (!lyrRes.active) return null;
                const sLyr = upload(`${layer.id}:lyrics`, lyrRes.canvas);
                if (!sLyr) return null;
                tex = sLyr.tex;
                srcAspect = sLyr.w / sLyr.h;
                shaderKind = 0;
            } else if (layer.kind === 'detection') {
                const grid = readDetectionGrid(src.tex);
                const det = renderDetectionCanvas(layer, layerT, grid.luma, grid.gw, grid.gh, width, height, detectCache.get(layer.id));
                if (!det) return null;
                detectCache.set(layer.id, det);
                const sDet = upload(`${layer.id}:detect`, det.canvas);
                if (!sDet) return null;
                tex = sDet.tex;
                srcAspect = sDet.w / sDet.h;
                shaderKind = 0;
            } else if (layer.kind === 'model3d') {
                if (!model3dRenderer) model3dRenderer = createModel3DRenderer();
                const m3dCanvas = model3dRenderer.renderLayer(
                    layer,
                    layerT,
                    loop,
                    audioBands,
                    width,
                    height,
                    model3dMeshes.get(layer.id) || null,
                );
                if (!m3dCanvas) return null;
                const sM3d = upload(`${layer.id}:m3d`, m3dCanvas);
                if (!sM3d) return null;
                tex = sM3d.tex;
                srcAspect = sM3d.w / sM3d.h;
                shaderKind = 0;
            } else if (layer.kind === 'solid') {
                const hasText = String(layer.text ?? '').trim().length > 0 || String(layer.subtext ?? '').trim().length > 0;
                if (!hasText) {
                    shaderKind = 2;
                } else {
                    const cached = renderSolidTitleCanvas(layer, width, height, titleCache.get(layer.id), layerT, loop);
                    if (cached) {
                        titleCache.set(layer.id, cached);
                        const s = upload(layer.id, cached.canvas, cached.key);
                        if (s) {
                            tex = s.tex;
                            srcAspect = s.w / s.h;
                        } else {
                            shaderKind = 2;
                        }
                    } else {
                        shaderKind = 2;
                    }
                }
            } else {
                const el = sources.get(layer.id);
                if (!el) return null;
                const s = upload(layer.id, el);
                if (!s) return null;
                tex = s.tex;
                srcAspect = s.w / s.h;
                const w = options.xfade?.get(layer.id) || 0;
                const el2 = w > 0 ? sources.get(`${layer.id}#b`) : null;
                const s2 = el2 ? upload(`${layer.id}#b`, el2) : null;
                if (s2) {
                    tex2 = s2.tex;
                    xfade = w;
                    optFlow = options.optFlow?.get?.(layer.id) || 0;
                }
            }

            // Per-layer AI Subject Cutout + Interactive Pen Roto-Mask Matte
            let matteTex = null;
            const hasAiCutout = Boolean(layer.aiCutout?.enabled && sources.get(layer.id));
            const hasRotoMask = Boolean(
                layer.rotoMask?.enabled
                && layer.rotoMask?.closed !== false
                && ((layer.rotoMask?.vertices?.length || 0) >= 3 || (layer.rotoMask?.keyframes?.length || 0) >= 1),
            );
            if (hasAiCutout || hasRotoMask) {
                const mState = matteCache.get(layer.id) || {};
                const aiCanvas = hasAiCutout
                    ? computeSubjectMatteCanvas(sources.get(layer.id), layer.aiCutout, 160, 90, mState)
                    : null;
                if (!mState.roto) mState.roto = {};
                const rotoCanvas = hasRotoMask
                    ? renderRotoMaskCanvas(layer.rotoMask, layerT, 384, 216, mState.roto)
                    : null;
                const combinedMatte = combineMatteCanvases(
                    aiCanvas,
                    rotoCanvas,
                    layer.rotoMask?.combineMode || 'intersect',
                    mState,
                );
                matteCache.set(layer.id, mState);
                if (combinedMatte) {
                    const sMatte = upload(`${layer.id}:matte`, combinedMatte);
                    if (sMatte) matteTex = sMatte.tex;
                }
            }

            // Per-layer 3D Depth Parallax Texture
            let depthTex = null;
            const depthOffset = computeDepthParallaxOffset(layer, layerT, loop, camState, audioBands);
            if (depthOffset.strength !== 0 && layer.depthMapData?.dataB64) {
                const dKey = layer.depthMapData.dataB64.slice(0, 32) + ':' + layer.depthMapData.width + 'x' + layer.depthMapData.height;
                let cachedDepth = depthTexCache.get(layer.id);
                if (!cachedDepth || cachedDepth.key !== dKey) {
                    const decoded = decodeDepthMapToRgba(layer.depthMapData);
                    if (decoded) {
                        const dTex = cachedDepth?.tex || gl.createTexture();
                        gl.bindTexture(gl.TEXTURE_2D, dTex);
                        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, decoded.width, decoded.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, decoded.rgba);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                        cachedDepth = { key: dKey, tex: dTex };
                        depthTexCache.set(layer.id, cachedDepth);
                    }
                }
                if (cachedDepth?.tex) depthTex = cachedDepth.tex;
            }

            const phase = (2 * Math.PI * layerT) / effectivePeriod(layer.period || 12, loop);
            const g = layer.kind === 'solid'
                ? [hexToRgb(layer.bgColor || layer.colorHex || '#0f091c')]
                : (layer.colors || []).map(hexToRgb);
            const chromaRgb = hexToRgb(layer.chromaColor || '#00b140');
            const defaultSolidAlpha = layer.kind === 'visualizer' ? 0 : 1;
            const defaultEdgeMode = (layer.kind === 'model3d' || layer.kind === 'lyrics' || layer.kind === 'detection')
                ? (layer.edge || 'transparent')
                : (layer.edge || 'mirror');

            const borderRgb = hexToRgb(layer.borderColor || '#ffffff');
            const shadowRgb = hexToRgb(layer.shadowColor || '#000000');
            const cL = Number(resolvedLayer.cropLeft ?? layer.cropLeft ?? 0);
            const cR = Number(resolvedLayer.cropRight ?? layer.cropRight ?? 0);
            const cT = Number(resolvedLayer.cropTop ?? layer.cropTop ?? 0);
            const cB = Number(resolvedLayer.cropBottom ?? layer.cropBottom ?? 0);
            const cornerR = Number(resolvedLayer.cornerRadius ?? layer.cornerRadius ?? 0);
            const edgeFth = Number(resolvedLayer.edgeFeather ?? layer.edgeFeather ?? 0);
            const borderW = Number(resolvedLayer.borderWidth ?? layer.borderWidth ?? 0);
            const dropSh = Number(resolvedLayer.dropShadow ?? layer.dropShadow ?? 0);
            const hasFraming = (cL > 1e-4 || cR > 1e-4 || cT > 1e-4 || cB > 1e-4 || cornerR > 1e-4 || edgeFth > 1e-4 || borderW > 1e-4 || dropSh > 1e-3) ? 1 : 0;

            const makeSetup = (baseTex, mode, prepared, overrideSrc = null, overrideXfade = null) => (L) => {
                bindTex(0, baseTex, L.u_tex);
                bindTex(1, prepared || overrideSrc || tex || baseTex, L.u_src);
                bindTex(2, tex2 || tex || baseTex, L.u_src2);
                if (L.u_audioTex) bindTex(3, audioVisTex || ensureAudioVisTexture('master', null), L.u_audioTex);
                if (L.u_matteTex) bindTex(4, matteTex || baseTex, L.u_matteTex);
                if (L.u_hasMatte) gl.uniform1f(L.u_hasMatte, matteTex && mode !== 2 ? 1 : 0);
                if (L.u_depthTex) bindTex(5, depthTex || baseTex, L.u_depthTex);
                if (L.u_depthParams) {
                    gl.uniform4f(
                        L.u_depthParams,
                        depthTex && mode !== 2 ? depthOffset.strength : 0,
                        depthOffset.focusPlane,
                        depthOffset.shiftX,
                        depthOffset.shiftY,
                    );
                }
                if (L.u_keepAlpha) gl.uniform1i(L.u_keepAlpha, isTransparentBg ? 1 : 0);
                if (L.u_crop) gl.uniform4f(L.u_crop, cL, cR, cT, cB);
                if (L.u_frameStyle) gl.uniform4f(L.u_frameStyle, cornerR, edgeFth, borderW, mode === 2 ? 0 : hasFraming);
                if (L.u_borderCol) gl.uniform3f(L.u_borderCol, borderRgb[0], borderRgb[1], borderRgb[2]);
                if (L.u_shadowParams) {
                    gl.uniform4f(
                        L.u_shadowParams,
                        dropSh,
                        Number(layer.shadowBlur ?? 0.045),
                        Number(layer.shadowOffsetX ?? 0),
                        Number(layer.shadowOffsetY ?? -0.024),
                    );
                }
                if (L.u_shadowCol) gl.uniform3f(L.u_shadowCol, shadowRgb[0], shadowRgb[1], shadowRgb[2]);
                gl.uniform1i(L.u_mode, mode);
                gl.uniform1f(L.u_xfade, overrideXfade !== null ? overrideXfade : xfade);
                if (L.u_optFlow) gl.uniform1f(L.u_optFlow, overrideXfade === 0 ? 0 : optFlow);
                gl.uniform1f(L.u_keyOn, layer.key ? 1 : 0);
                gl.uniform1f(L.u_keyLow, layer.keyLow ?? 0.08);
                gl.uniform1f(L.u_keySoft, layer.keySoft ?? 0.15);
                gl.uniform1f(L.u_keyInv, layer.keyInvert ? 1 : 0);
                if (L.u_chromaOn) gl.uniform1f(L.u_chromaOn, layer.chromaKey ? 1 : 0);
                if (L.u_chromaCol) gl.uniform3f(L.u_chromaCol, chromaRgb[0], chromaRgb[1], chromaRgb[2]);
                if (L.u_chromaParams) {
                    gl.uniform3f(
                        L.u_chromaParams,
                        Number(layer.chromaSimilarity ?? 0.18),
                        Number(layer.chromaSmoothness ?? 0.08),
                        Number(layer.chromaSpill ?? 0.65),
                    );
                }
                gl.uniform1i(L.u_kind, shaderKind);
                gl.uniform1f(L.u_srcAspect, srcAspect);
                gl.uniform1i(L.u_fit, layer.fit === 'contain' ? 1 : 0);
                gl.uniform1i(L.u_edge, defaultEdgeMode === 'transparent' ? 0 : 1);
                gl.uniform1f(L.u_scale, proj.scale ?? 1);
                gl.uniform1f(L.u_rotation, ((proj.rotation || 0) * Math.PI) / 180);
                gl.uniform1f(L.u_opacity, effectiveOpacity);
                gl.uniform2f(L.u_offset, proj.x || 0, proj.y || 0);
                gl.uniform1i(L.u_blend, Math.max(0, BLEND_MODES.indexOf(layer.blend)));
                gl.uniform1f(L.u_phase, phase);
                if (L.u_solidAlpha) gl.uniform1f(L.u_solidAlpha, layer.bgOpacity ?? defaultSolidAlpha);
                if (L.u_partParams) {
                    gl.uniform4f(
                        L.u_partParams,
                        Number(layer.particleMode ?? 0),
                        Number(layer.particleDensity ?? 1),
                        Number(layer.particleSize ?? 1),
                        Number(layer.particleTurbulence ?? 0.85),
                    );
                }
                if (L.u_partAudio) gl.uniform1f(L.u_partAudio, Number(layer.particleAudio ?? 0.5));
                if (L.u_genParams) {
                    gl.uniform4f(
                        L.u_genParams,
                        genModeIdx,
                        Number(layer.generatorComplexity ?? 1.0),
                        Number(layer.generatorSpeed ?? 1.0),
                        Number(layer.generatorAudio ?? 0.85),
                    );
                }
                if (L.u_visParams) {
                    gl.uniform4f(
                        L.u_visParams,
                        visModeIdx,
                        Number(layer.visualizerScale ?? layer.visScale ?? 1.0),
                        Number(layer.visualizerGlow ?? layer.visGlow ?? 1.0),
                        hasArtwork,
                    );
                }
                const [a, b, c] = [g[0] || [0.74, 0.67, 0.91], g[1] || [0.22, 0.74, 0.98], g[2] || [0.05, 0.03, 0.12]];
                gl.uniform3f(L.u_g0, ...a);
                gl.uniform3f(L.u_g1, ...b);
                gl.uniform3f(L.u_g2, ...c);
            };

            const own = activeEffects.filter((entry) => Array.isArray(entry.fx.layers) && entry.fx.layers.includes(layer.id));
            return {
                layer,
                resolvedLayer,
                proj,
                tex,
                tex2,
                own,
                makeSetup,
            };
        };

        const renderIsolatedLayer = (ctx, bufA, bufB, baseTex, overrideSrc = null, overrideXfade = null) => {
            let cur = bufA;
            let next = bufB;
            draw(progs.layer, cur, ctx.makeSetup(baseTex, 1, null, overrideSrc, overrideXfade));
            for (const entry of ctx.own) {
                applyEffect(entry, cur, next, `${entry.fx.id}@${ctx.layer.id}`, ALPHA_MODES[entry.def.alpha] ?? 0);
                [cur, next] = [next, cur];
            }
            if (ctx.proj.cocRadiusPx > 0.35) {
                const cocScaled = ctx.proj.cocRadiusPx * (height / 1080);
                draw(progs.dof, next, (L) => {
                    bindTex(0, cur.tex, L.u_tex);
                    gl.uniform1f(L.u_cocPx, cocScaled);
                });
                [cur, next] = [next, cur];
            }
            return { cur, next };
        };

        for (let layerIdx = 0; layerIdx < layersList.length; layerIdx++) {
            if (consumedMatteIndices.has(layerIdx)) continue;
            const layer = layersList[layerIdx];
            if (!isVisualLayerRendered(layer, layersList)) continue;
            const ctx = prepareLayerContext(layer, false);
            if (!ctx) continue;

            const matteModeIdx = layerIdx + 1 < layersList.length ? getTrackMatteModeIndex(layer.trackMatte) : 0;
            let matteTex = null;
            if (matteModeIdx > 0) {
                const stencilLayer = layersList[layerIdx + 1];
                const stencilCtx = prepareLayerContext(stencilLayer, true);
                if (stencilCtx) {
                    const mA = tempTarget('matteA', width, height);
                    const mB = tempTarget('matteB', width, height);
                    const isoStencil = renderIsolatedLayer(stencilCtx, mA, mB, src.tex);
                    matteTex = isoStencil.cur.tex;
                }
            }

            const needsIsolatedPass = ctx.own.length > 0 || ctx.proj.cocRadiusPx > 0.35 || matteModeIdx > 0;
            const transIdx = getTransitionTypeIndex(ctx.resolvedLayer.transitionType);
            const transProg = Number(ctx.resolvedLayer.transitionProgress || 0);
            const isSegmentGpuTrans = Boolean(ctx.resolvedLayer.secondary && transIdx > 0 && transProg > 0 && transProg < 1 && ctx.tex2);
            const isLayerEntryGpuTrans = Boolean(!ctx.resolvedLayer.secondary && transIdx > 0 && transProg > 0 && transProg < 1);

            const compositeLayerInto = (targetOut, overrideSrc = null, overrideXfade = null) => {
                if (matteModeIdx > 0 && !matteTex) {
                    // Stencil layer inactive/empty -> Alpha/Luma matte hides fill, Inverted matte shows fill
                    if (matteModeIdx === 1 || matteModeIdx === 3) {
                        if (targetOut !== src) {
                            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fb);
                            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targetOut.fb);
                            gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
                        }
                        return;
                    }
                }
                if (needsIsolatedPass) {
                    if (!solo) solo = [makeTarget(width, height), makeTarget(width, height)];
                    let { cur, next } = renderIsolatedLayer(ctx, solo[0], solo[1], src.tex, overrideSrc, overrideXfade);
                    if (matteModeIdx > 0 && matteTex) {
                        draw(progs.applyMatte, next, (L) => {
                            bindTex(0, cur.tex, L.u_tex);
                            bindTex(1, matteTex, L.u_prev);
                            gl.uniform1i(L.u_matteMode, matteModeIdx);
                        });
                        [cur, next] = [next, cur];
                    }
                    draw(progs.layer, targetOut, ctx.makeSetup(src.tex, 2, cur.tex, overrideSrc, overrideXfade));
                } else {
                    draw(progs.layer, targetOut, ctx.makeSetup(src.tex, 0, null, overrideSrc, overrideXfade));
                }
            };

            const echoState = computeEchoGhostState(layer, audioBands);
            if (echoState.enabled) {
                let ring = echoCache.get(layer.id) || [];
                // Draw trailing translucent silhouettes behind the current layer
                const ghostBufA = tempTarget('echoA', width, height);
                const ghostBufB = tempTarget('echoB', width, height);
                let curOut = src;
                for (let gIdx = 0; gIdx < Math.min(echoState.count, ring.length); gIdx++) {
                    const ghostEntry = ring[gIdx];
                    const ghostAlpha = Math.pow(echoState.decay, gIdx + 1) * 0.72;
                    if (ghostAlpha <= 0.02) continue;
                    const nextOut = curOut === ghostBufA ? ghostBufB : ghostBufA;
                    draw(progs.layer, nextOut, (L) => {
                        ctx.makeSetup(curOut.tex, 2, ghostEntry.target.tex)(L);
                        gl.uniform1f(L.u_opacity, ghostAlpha);
                    });
                    curOut = nextOut;
                }
                if (curOut !== src) {
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, curOut.fb);
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, src.fb);
                    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
                }
                // Capture current isolated frame into echoCache if spread interval elapsed (or loop wrapped)
                const lastStamp = ring[0]?.t;
                const wrapped = lastStamp !== undefined && t < lastStamp - 0.1;
                if (wrapped || lastStamp === undefined || (t - lastStamp) >= echoState.spreadSec) {
                    const isoA = tempTarget('echoIsoA', width, height);
                    const isoB = tempTarget('echoIsoB', width, height);
                    const { cur: isoCur } = renderIsolatedLayer(ctx, isoA, isoB, src.tex);
                    const snap = ring.length >= 6 ? ring.pop().target : makeTarget(width, height);
                    if (snap.w !== width || snap.h !== height) {
                        freeTarget(snap);
                    }
                    const dstSnap = (snap.w === width && snap.h === height) ? snap : makeTarget(width, height);
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, isoCur.fb);
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dstSnap.fb);
                    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
                    ring.unshift({ t, target: dstSnap });
                    echoCache.set(layer.id, ring.slice(0, 6));
                }
            } else if (echoCache.has(layer.id)) {
                for (const item of echoCache.get(layer.id)) freeTarget(item.target);
                echoCache.delete(layer.id);
            }

            if (isSegmentGpuTrans) {
                const segA = tempTarget('transSegA', width, height);
                const segB = tempTarget('transSegB', width, height);
                compositeLayerInto(segA, ctx.tex, 0);
                compositeLayerInto(segB, ctx.tex2, 0);
                draw(progs.transition, dst, (L) => {
                    bindTex(0, segA.tex, L.u_tex);
                    bindTex(1, segB.tex, L.u_prev);
                    gl.uniform1i(L.u_transType, transIdx);
                    gl.uniform1f(L.u_prog, transProg);
                });
            } else if (isLayerEntryGpuTrans) {
                const transIn = tempTarget('transIn', width, height);
                compositeLayerInto(transIn);
                draw(progs.transition, dst, (L) => {
                    bindTex(0, src.tex, L.u_tex);
                    bindTex(1, transIn.tex, L.u_prev);
                    gl.uniform1i(L.u_transType, transIdx);
                    gl.uniform1f(L.u_prog, transProg);
                });
            } else {
                compositeLayerInto(dst);
            }
            swap();
        }

        const splitCfg = options.splitCompare;
        let splitDryTex = null;
        if (splitCfg && splitCfg.enabled) {
            const dryBuf = tempTarget('splitDry', width, height);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fb);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dryBuf.fb);
            gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            splitDryTex = dryBuf.tex;
        }

        for (const entry of activeEffects) {
            if (Array.isArray(entry.fx.layers)) continue;
            applyEffect(entry, src, dst, entry.fx.id, isTransparentBg ? (ALPHA_MODES[entry.def.alpha] ?? 0) : 3);
            swap();
        }
        // Feedback of effects switched off or removed: dropped, so turning
        // one back on starts clean.
        for (const [id, t2] of history) {
            if (!live.has(id)) {
                freeTarget(t2);
                history.delete(id);
            }
        }
        const presentFxIds = new Set((project.effects || []).filter((e) => e?.lutData?.dataB64).map((e) => e.id));
        for (const [fxId, lutEntry] of lutCache) {
            if (!presentFxIds.has(fxId)) {
                if (lutEntry?.tex) gl.deleteTexture(lutEntry.tex);
                lutCache.delete(fxId);
            }
        }

        draw(progs.present, null, (L) => {
            bindTex(0, src.tex, L.u_tex);
            if (L.u_keepAlpha) gl.uniform1i(L.u_keepAlpha, isTransparentBg ? 1 : 0);
            if (L.u_splitOn) gl.uniform1i(L.u_splitOn, splitDryTex ? 1 : 0);
            if (L.u_splitPos) gl.uniform1f(L.u_splitPos, Math.max(0.02, Math.min(0.98, Number(splitCfg?.pos ?? 0.5))));
            if (L.u_splitVertical) gl.uniform1i(L.u_splitVertical, splitCfg?.vertical === false ? 0 : 1);
            if (L.u_dryTex) bindTex(1, splitDryTex || src.tex, L.u_dryTex);
        });
        lastOutTex = src.tex;
    };

    let lastOutTex = null;
    let scopeFbo = null;
    let scopeBuf = null;

    /**
     * Reads a lightweight 64×36 RGBA8 downsample of the last rendered frame
     * for real-time RGB Parade / Luma Waveform / Histogram scopes (< 0.05 ms).
     */
    const sampleScopePixels = (sw = 64, sh = 36) => {
        if (!lastOutTex || gl.isContextLost()) return null;
        if (!scopeFbo || scopeFbo.w !== sw || scopeFbo.h !== sh) {
            if (scopeFbo) {
                gl.deleteTexture(scopeFbo.tex);
                gl.deleteFramebuffer(scopeFbo.fb);
            }
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            const fb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            scopeFbo = { tex, fb, w: sw, h: sh };
            scopeBuf = new Uint8Array(sw * sh * 4);
        }
        draw(progs.present, scopeFbo, (L) => bindTex(0, lastOutTex, L.u_tex));
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scopeFbo.fb);
        gl.readPixels(0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, scopeBuf);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        return { w: sw, h: sh, width: sw, height: sh, data: scopeBuf };
    };

    const resetHistory = () => {
        for (const t of history.values()) freeTarget(t);
        history.clear();
    };

    const setModel3DMesh = (id, mesh) => {
        if (!id) return;
        if (mesh && mesh.vertexCount > 0) model3dMeshes.set(id, mesh);
        else model3dMeshes.delete(id);
    };

    const forgetSource = (id) => {
        for (const key of [id, `${id}:gen`, `${id}:lyrics`, `${id}:detect`, `${id}:matte`, `${id}:m3d`]) {
            const s = sourceTex.get(key);
            if (s) gl.deleteTexture(s.tex);
            sourceTex.delete(key);
        }
        titleCache.delete(id);
        titleCache.delete(`${id}:gen`);
        lyricsCache.delete(id);
        detectCache.delete(id);
        matteCache.delete(id);
        const dt = depthTexCache.get(id);
        if (dt?.tex) gl.deleteTexture(dt.tex);
        depthTexCache.delete(id);
        const ec = echoCache.get(id);
        if (ec) {
            for (const item of ec) freeTarget(item.target);
            echoCache.delete(id);
        }
        model3dMeshes.delete(id);
    };

    let renderer = '';
    try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch {
        renderer = '';
    }

    return {
        gl,
        halfFloat: half,
        renderer,
        maxSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        setSize,
        render,
        sampleScopePixels,
        resetHistory,
        forgetSource,
        setModel3DMesh,
        get size() {
            return { width, height };
        },
    };
}
