// Kaona Frame — moteur d'émulation film WebGL2 (GLSL ES 3.00), réutilisable dans Develop, Edit et
// Animate. Il travaille dans le contexte WebGL2 de l'hôte : l'hôte dessine son image dans
// `inputTarget()`, puis `render()` enchaîne les passes et dessine le résultat dans le tampon voulu.
//
// Passes (toutes en demi-flottant si EXT_color_buffer_float existe, sinon 8 bits encodés) :
//   1. scène     : sRGB → linéaire, reconstruction des hautes lumières, exposition / balance /
//                  scintillement, gate weave, objectif simulé, verre (Prisme) ;
//   2. diffusion : pyramide de flous pondérés (filtre de diffusion + bloom d'objectif), énergie conservée ;
//   3. halation  : pyramide des hautes lumières, rayon rouge > vert, aura large (sans anti-halo) ;
//   4. négatif   : matrice spectrale, halation dans les couches, LUT A (densités), grain dans les densités ;
//   5. tirage    : acutance, lumières de tirage, LUT B (tirage / scan), saturation, poussières, mélange.
//
// Les couleurs viennent de film-model.js (LUT précalculées) : le GPU ne fait qu'échantillonner.

import {
    normalizeFilmSettings, buildFilmModel, bakeNegativeLut, bakePrintLut, filmLutKey,
    LUT_A_STOPS, LUT_B_MAX_D, printerLightShift, whiteBalanceGains, spectralMatrixFor,
    grainParams, halationParams,
} from './film-model.js';
import { getFilmGauge } from './film-stocks.js';
import { gateWeaveAt, flickerGainAt, grainSeedAt, breathAt, overscanGaugeCode } from './film-motion.js';
import { diffusionResponse, pyramidWeightsForRadius } from './diffusion.js';
import { lensResponse } from './lens-sim.js';
import { glassUniforms } from './glass.js';

const VS = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
in vec2 v_uv;
out vec4 o_color;
uniform float u_enc;
vec3 encS(vec3 x) { return u_enc > 0.5 ? x / (1.0 + max(x, vec3(0.0))) : x; }
vec3 decS(vec3 y) { return u_enc > 0.5 ? y / max(vec3(1e-4), 1.0 - y) : y; }
vec3 encD(vec3 d) { return u_enc > 0.5 ? d / ${LUT_B_MAX_D.toFixed(2)} : d; }
vec3 decD(vec3 d) { return u_enc > 0.5 ? d * ${LUT_B_MAX_D.toFixed(2)} : d; }
float s2l(float v) { return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4); }
vec3 s2l(vec3 c) { return vec3(s2l(c.r), s2l(c.g), s2l(c.b)); }
float l2s(float v) { v = max(v, 0.0); return v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1.0 / 2.4) - 0.055; }
vec3 l2s(vec3 c) { return vec3(l2s(c.r), l2s(c.g), l2s(c.b)); }
vec2 fold(vec2 uv) { vec2 m = mod(uv, 2.0); return mix(m, 2.0 - m, step(1.0, m)); }
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float hashf(ivec2 c, uint seed) { return float(pcg(uint(c.x + 65536) * 1973u + pcg(uint(c.y + 65536) * 9277u + seed))) / 4294967295.0; }
`;

const SCENE_FS = `${HEAD}
uniform sampler2D u_in;
uniform float u_aspect;
uniform float u_yDown;
uniform float u_maxLod;
uniform float u_headroom;
uniform vec3 u_gain;
uniform vec4 u_weave;      // dx, dy (fraction de hauteur), rotation, zoom
uniform int u_lensOn;
uniform vec4 u_lensK;      // k1, k2, aberration chromatique, flou de champ
uniform vec4 u_lensV;      // vignettage, exposant, coma, -
uniform vec3 u_lensCast;
uniform vec2 u_lensC;
uniform int u_glass;
uniform vec4 u_gA;         // x, y, angle, taille
uniform vec4 u_gB;         // force, dispersion, douceur, reflet
uniform vec4 u_gC;         // renfort HL, glissement de point, facettes, bords
uniform float u_time;
uniform vec3 u_vig;        // vignettage : diaphragmes aux coins, rayon, douceur

vec2 toP(vec2 uv) { return vec2(uv.x * u_aspect, u_yDown > 0.5 ? uv.y : 1.0 - uv.y); }
vec2 toUv(vec2 P) { return vec2(P.x / u_aspect, u_yDown > 0.5 ? P.y : 1.0 - P.y); }

float fetchC(vec2 P, float lod, int c, int edge) {
  vec2 uv = toUv(P);
  float extra = 0.0;
  if (edge == 0) {
    uv = fold(uv);
  } else {
    bool outside = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));
    uv = clamp(uv, 0.0, 1.0);
    if (edge == 2 && outside) extra = 4.0;
  }
  return s2l(textureLod(u_in, uv, clamp(lod + extra, 0.0, u_maxLod))[c]);
}

vec2 lensMap(vec2 P, float caScale) {
  vec2 C = vec2(u_lensC.x * u_aspect, u_lensC.y);
  float norm = 0.5 * length(vec2(u_aspect, 1.0));
  vec2 d = (P - C) / norm;
  float r2 = dot(d, d);
  float f = 1.0 + u_lensK.x * r2 + u_lensK.y * r2 * r2;
  return C + d * f * (1.0 + caScale) * norm;
}

float glassChannel(vec2 P, int c, float baseLod) {
  vec2 pos = vec2(u_gA.x * u_aspect, u_gA.y);
  float ang = u_gA.z;
  float size = max(u_gA.w, 0.02);
  float str = u_gB.x;
  float disp = u_gB.y;
  float soft = max(u_gB.z, 0.002);
  float refl = u_gB.w;
  float hb = u_gC.x;
  float fs = u_gC.y;
  float nf = max(u_gC.z, 2.0);
  int edge = int(u_gC.w + 0.5);
  float k = 1.0 + disp * 0.35 * (c == 0 ? -1.0 : (c == 2 ? 1.0 : 0.0));
  vec2 q = rot2(-ang) * (P - pos) / size;
  vec2 ax = rot2(ang) * vec2(1.0, 0.0);
  float cov = 0.0;
  vec2 Pr = P;
  float lodR = baseLod + soft * 3.0;
  float lodD = baseLod;
  float reflW = 0.0;
  vec2 Pm = 2.0 * pos - P;
  if (u_glass == 1) {
    cov = smoothstep(-soft * 0.5, soft * 0.5, q.x);
    Pr = P - ax * str * 0.12 * k * size;
    reflW = refl * cov * (1.0 - cov) * 4.0;
  } else if (u_glass == 2) {
    cov = smoothstep(-soft * 0.5, soft * 0.5, q.x);
    float m = 1.0 + 0.4 * str * k;
    Pr = pos + (P - pos) / m;
    lodR = baseLod;
    lodD = baseLod + fs * 5.0 + soft;
    reflW = refl * cov * (1.0 - cov) * 4.0;
  } else if (u_glass == 3) {
    float fall = 1.0 - smoothstep(0.6, 1.0 + soft, length(q));
    cov = clamp(0.55 * str, 0.0, 0.8) * fall;
    vec2 d = P - pos;
    vec2 mir = d - 2.0 * dot(d, ax) * ax;
    Pr = pos + mir * (1.0 + 0.05 * k * str) + ax * 0.06 * str * size * k;
    reflW = refl * fall * 0.5;
  } else if (u_glass == 4) {
    float r = length(q);
    float a = atan(q.y, q.x) + 3.14159265;
    float seg = 6.2831853 / nf;
    float idx = floor(a / seg);
    float ac = -3.14159265 + (idx + 0.5) * seg;
    float edgeD = abs(fract(a / seg) - 0.5) * 2.0;
    vec2 dir = rot2(ang) * vec2(cos(ac), sin(ac));
    cov = 1.0 - smoothstep(1.0 - soft * 0.5, 1.0 + soft * 0.5, r);
    Pr = P + dir * str * 0.10 * k * size * smoothstep(0.0, 0.25 + soft, r);
    lodR += smoothstep(0.75, 1.0, edgeD) * 3.0 * (0.3 + soft);
    reflW = refl * cov * smoothstep(0.8, 1.0, edgeD) * 0.6;
  } else if (u_glass == 5) {
    float r = length(q);
    float h = sqrt(max(0.0, 1.0 - r * r));
    cov = 1.0 - smoothstep(1.0 - soft * 0.3, 1.0 + soft * 0.3, r);
    float m = mix(1.0, 1.0 / (1.0 + 0.9 * str * k), h);
    Pr = pos + (P - pos) * m;
    lodR = baseLod + soft * 1.5 * (1.0 - h);
    reflW = refl * cov * pow(1.0 - h, 3.0) * 1.5;
  } else {
    float band = 1.0 - smoothstep(1.0 - soft * 0.5, 1.0 + soft * 0.5, abs(q.x));
    cov = band;
    float w = sin(q.y * 10.0 + u_time * 2.0) + 0.5 * sin(q.y * 23.0 - u_time * 1.3);
    Pr = P + ax * w * str * 0.036 * k * size;
    lodR = baseLod + soft;
    reflW = refl * band * 0.2;
  }
  float vd = fetchC(P, lodD, c, edge);
  float vr = fetchC(Pr, lodR, c, edge);
  vr *= 1.0 + hb * smoothstep(0.55, 1.0, vr);
  float v = mix(vd, vr, cov);
  if (reflW > 0.001) v += fetchC(Pm, lodR + 1.0, c, edge) * reflW * 0.5;
  return v;
}

void main() {
  vec2 P0 = toP(v_uv);
  vec2 Cc = vec2(0.5 * u_aspect, 0.5);
  vec2 P = Cc + rot2(u_weave.z) * (P0 - Cc) / u_weave.w + u_weave.xy;
  vec2 LC = vec2(u_lensC.x * u_aspect, u_lensC.y);
  float norm = 0.5 * length(vec2(u_aspect, 1.0));
  float rn = length(P - LC) / norm;
  vec3 lin;
  for (int c = 0; c < 3; c++) {
    float ca = c == 0 ? 1.0 : (c == 2 ? -1.0 : 0.0);
    vec2 Pl = P;
    float lod = 0.0;
    vec2 comaStep = vec2(0.0);
    if (u_lensOn == 1) {
      Pl = lensMap(P, ca * u_lensK.z);
      lod = u_lensK.w * rn * rn * 2.5;
      comaStep = normalize(P - LC + vec2(1e-5)) * u_lensV.z * 0.004 * rn * rn;
    }
    float v;
    if (u_glass > 0) {
      v = glassChannel(Pl, c, lod);
    } else if (u_lensOn == 1 && u_lensV.z > 0.0) {
      v = fetchC(Pl, lod, c, 0) * 0.5 + fetchC(Pl + comaStep, lod, c, 0) * 0.3 + fetchC(Pl + 2.0 * comaStep, lod + 0.5, c, 0) * 0.2;
    } else {
      v = fetchC(Pl, lod, c, 0);
    }
    lin[c] = v;
  }
  float mx = max(lin.r, max(lin.g, lin.b));
  float t = clamp((mx - 0.55) / 0.45, 0.0, 1.0);
  float s = t * t * (3.0 - 2.0 * t);
  vec3 scene = lin * exp2(u_headroom * s * s);
  if (u_lensOn == 1) {
    float rr = min(rn, 1.0);
    scene *= 1.0 - u_lensV.x * pow(rr, u_lensV.y);
    scene *= mix(vec3(1.0), u_lensCast, rr * rr);
  }
  if (u_vig.x != 0.0) {
    // Dans l'exposition, avant le négatif : les coins passent par le pied de la courbe, comme sur film.
    float rv = length(P - Cc) / norm;
    scene *= exp2(-u_vig.x * smoothstep(u_vig.y, u_vig.y + u_vig.z, rv));
  }
  o_color = vec4(encS(max(scene * u_gain, vec3(0.0))), 1.0);
}`;

const DOWN_FS = `${HEAD}
uniform sampler2D u_src;
uniform vec2 u_texel;
uniform int u_pre;          // 0 aucun, 1 diffusion (renfort HL), 2 halation (seuil)
uniform vec4 u_preP;        // seuil / renfort
uniform int u_edge;         // 0 prolonge, 1 miroir, 2 noir
vec3 tap(vec2 uv) {
  if (u_edge == 2 && (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))))) return vec3(0.0);
  vec2 u2 = u_edge == 1 ? fold(uv) : clamp(uv, 0.0, 1.0);
  vec3 c = decS(textureLod(u_src, u2, 0.0).rgb);
  if (u_pre == 1) {
    float m = max(c.r, max(c.g, c.b));
    c *= 1.0 + 4.0 * u_preP.x * smoothstep(0.9, 2.6, m);
  } else if (u_pre == 2) {
    float l = c.r * 0.8 + c.g * 0.2;
    float k = smoothstep(u_preP.x * 0.55, u_preP.x * 1.6, l);
    c = vec3(l * k);
  }
  return min(c, vec3(48.0));
}
void main() {
  vec2 t = u_texel;
  vec2 uv = v_uv;
  vec3 a = tap(uv + t * vec2(-2.0, 2.0)), b = tap(uv + t * vec2(0.0, 2.0)), c = tap(uv + t * vec2(2.0, 2.0));
  vec3 d = tap(uv + t * vec2(-2.0, 0.0)), e = tap(uv), f = tap(uv + t * vec2(2.0, 0.0));
  vec3 g = tap(uv + t * vec2(-2.0, -2.0)), h = tap(uv + t * vec2(0.0, -2.0)), i = tap(uv + t * vec2(2.0, -2.0));
  vec3 j = tap(uv + t * vec2(-1.0, 1.0)), k = tap(uv + t * vec2(1.0, 1.0)), l = tap(uv + t * vec2(-1.0, -1.0)), m = tap(uv + t * vec2(1.0, -1.0));
  vec3 r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  o_color = vec4(encS(r), 1.0);
}`;

const UP_FS = `${HEAD}
uniform sampler2D u_cur;
uniform sampler2D u_low;
uniform int u_hasLow;
uniform vec3 u_w;
uniform vec2 u_lowTexel;
void main() {
  vec3 c = decS(texture(u_cur, v_uv).rgb) * u_w;
  if (u_hasLow == 1) {
    vec2 t = u_lowTexel;
    vec3 s = decS(texture(u_low, v_uv).rgb) * 4.0;
    s += (decS(texture(u_low, v_uv + vec2(t.x, 0.0)).rgb) + decS(texture(u_low, v_uv - vec2(t.x, 0.0)).rgb)
        + decS(texture(u_low, v_uv + vec2(0.0, t.y)).rgb) + decS(texture(u_low, v_uv - vec2(0.0, t.y)).rgb)) * 2.0;
    s += decS(texture(u_low, v_uv + t).rgb) + decS(texture(u_low, v_uv - t).rgb)
        + decS(texture(u_low, v_uv + vec2(t.x, -t.y)).rgb) + decS(texture(u_low, v_uv + vec2(-t.x, t.y)).rgb);
    c += s / 16.0;
  }
  o_color = vec4(encS(c), 1.0);
}`;

const COMP_FS = `${HEAD}
uniform sampler2D u_scene;
uniform sampler2D u_blur;
uniform float u_w0;
uniform vec2 u_frac;        // fraction diffusée, absorption
void main() {
  vec3 s = decS(texture(u_scene, v_uv).rgb);
  vec3 b = s * u_w0 + decS(texture(u_blur, v_uv).rgb);
  vec3 r = s * (1.0 - u_frac.x) + b * u_frac.x * (1.0 - u_frac.y);
  o_color = vec4(encS(max(r, vec3(0.0))), 1.0);
}`;

const NEG_FS = `${HEAD}
uniform sampler2D u_exp;
uniform sampler2D u_halo;
uniform sampler3D u_lutA;
uniform float u_lutN;
uniform vec2 u_lutDom;
uniform mat3 u_spec;
uniform int u_halOn;
uniform vec4 u_hal;         // force, chaleur, aura, mono
uniform float u_grainOn;
uniform vec4 u_grainA;      // quantité, rugosité, chroma, rapport d'aspect
uniform vec3 u_grainRms;
uniform vec3 u_grainSize;
uniform vec3 u_zones;
uniform vec2 u_grainSeed;
uniform vec3 u_dmin;

float gauss(ivec2 c, uint seed) {
  return (hashf(c, seed) + hashf(c, seed + 101u) + hashf(c, seed + 211u) - 1.5) * 2.0;
}
float vnoise(vec2 p, uint seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 ii = ivec2(i);
  float a = gauss(ii, seed), b = gauss(ii + ivec2(1, 0), seed);
  float c = gauss(ii + ivec2(0, 1), seed), d = gauss(ii + ivec2(1, 1), seed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.37;
}
float grainLayer(vec2 px, float size, float rough, uint seed) {
  float s = max(size, 1.0);
  float amp = min(1.0, size);
  vec2 p = px / s;
  float n1 = vnoise(p, seed);
  float n2 = vnoise(p * 0.45 + 17.3, seed + 7u);
  return amp * (n1 + rough * n2) * inversesqrt(1.0 + rough * rough);
}
float sigmaFor(float dn, float rms) {
  float x = max(dn, 0.0);
  float base = rms * sqrt(x + 0.02) * exp(-0.28 * x) * 1.55;
  float ws = exp(-pow(x - 0.15, 2.0) / (2.0 * 0.18 * 0.18));
  float wm = exp(-pow(x - 0.75, 2.0) / (2.0 * 0.32 * 0.32));
  float wh = exp(-pow(x - 1.55, 2.0) / (2.0 * 0.45 * 0.45));
  return base * (ws * u_zones.x + wm * u_zones.y + wh * u_zones.z) / (ws + wm + wh + 1e-6);
}
void main() {
  vec3 E = decS(texture(u_exp, v_uv).rgb);
  vec3 L = u_spec * E;
  if (u_halOn == 1) {
    vec3 h = decS(texture(u_halo, v_uv).rgb);
    if (u_hal.w > 0.5) {
      L += vec3(h.r * u_hal.x + h.b * u_hal.z);
    } else {
      L.r += h.r * u_hal.x + h.b * u_hal.z;
      L.g += (h.g * u_hal.x + h.b * u_hal.z * 0.3) * u_hal.y;
    }
  }
  vec3 st = log2(max(L, vec3(1e-9)) / 0.18);
  vec3 uvw = clamp((st - u_lutDom.x) / (u_lutDom.y - u_lutDom.x), 0.0, 1.0);
  uvw = (uvw * (u_lutN - 1.0) + 0.5) / u_lutN;
  vec3 D = texture(u_lutA, uvw).rgb;
  if (u_grainOn > 0.5) {
    vec2 px = gl_FragCoord.xy * vec2(1.0, u_grainA.w) + u_grainSeed;
    float rough = u_grainA.y;
    float chroma = u_grainA.z;
    float nm = grainLayer(px, u_grainSize.g, rough, 11u);
    float norm = inversesqrt((1.0 - chroma) * (1.0 - chroma) + chroma * chroma);
    vec3 n;
    n.r = (nm * (1.0 - chroma) + grainLayer(px, u_grainSize.r, rough, 23u) * chroma) * norm;
    n.g = (nm * (1.0 - chroma) + grainLayer(px + 71.0, u_grainSize.g, rough, 37u) * chroma) * norm;
    n.b = (nm * (1.0 - chroma) + grainLayer(px, u_grainSize.b, rough, 53u) * chroma) * norm;
    vec3 dn = D - u_dmin;
    D += u_grainA.x * vec3(sigmaFor(dn.r, u_grainRms.r), sigmaFor(dn.g, u_grainRms.g), sigmaFor(dn.b, u_grainRms.b)) * n;
  }
  o_color = vec4(encD(max(D, vec3(0.0))), 1.0);
}`;

const PRINT_FS = `${HEAD}
uniform sampler2D u_dens;
uniform sampler2D u_orig;
uniform sampler3D u_lutB;
uniform float u_lutN;
uniform vec3 u_shift;
uniform vec4 u_acu;         // acutance, rayon 1, rayon 2, adoucissement
uniform vec2 u_texel;
uniform vec2 u_res;
uniform float u_sat;
uniform float u_amount;
uniform vec2 u_bypass;      // mode, position
uniform vec4 u_dust;        // poussières, image, graine, rayures
uniform float u_hair;       // cheveux dans le couloir
uniform vec4 u_over;        // bords de pellicule : actif, échelle, format, images voisines
uniform vec2 u_monitor;     // moniteurs de Develop : fausses couleurs IRE, écrêtage
uniform float u_yDown;
vec3 dAt(vec2 uv) { return decD(texture(u_dens, uv).rgb); }
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0); return length(pa - ba * h); }
float h1(int a, int b, uint s) { return hashf(ivec2(a, b), s); }
// Fausses couleurs IRE (même échelle que Develop) : violet < 4, bleu < 16, cyan < 28,
// vert 38–46 (gris 18 %), rose 50–58 (peau), jaune ≥ 84, rouge ≥ 95.
vec3 falseColorIre(float luma) {
  float ire = clamp(luma * 100.0, 0.0, 100.0);
  if (ire < 4.0) return vec3(0.424, 0.125, 0.725);
  if (ire < 16.0) return vec3(0.149, 0.400, 0.922);
  if (ire < 28.0) return vec3(0.204, 0.698, 0.839);
  if (ire >= 38.0 && ire <= 46.0) return vec3(0.133, 0.773, 0.369);
  if (ire >= 50.0 && ire <= 58.0) return vec3(0.957, 0.502, 0.596);
  if (ire >= 95.0) return vec3(0.937, 0.137, 0.173);
  if (ire >= 84.0) return vec3(0.961, 0.776, 0.165);
  return vec3(clamp(luma * 0.84 + 0.07, 0.0, 0.92));
}

// Bords de pellicule. Entrée : position en hauteurs de sortie, centrée. Renvoie 1 dans l'image
// (uvTop = coordonnées dans l'image, de haut en bas), 0 sur le bord, dont la couleur (linéaire) va dans col.
float overscanAt(vec2 q, float asp, out vec2 uvTop, out vec3 col, out float dim) {
  int g = int(u_over.z + 0.5);
  bool horiz = g == 4;
  vec2 hs = 0.5 * u_over.y * vec2(asp, 1.0);
  float fh = horiz ? 2.0 * hs.x : 2.0 * hs.y;   // le long du défilement
  float cw = horiz ? 2.0 * hs.y : 2.0 * hs.x;   // en travers
  float a = horiz ? q.x : q.y;
  float c = horiz ? q.y : q.x;
  // Format : bande en travers, perforations par image, taille le long et en travers, un seul côté, interimage.
  float band = 0.27, nPerf = 4.0, pl = 0.106, pw = 0.149, oneSide = 0.0, gap = 0.06;
  if (g == 1) { band = 0.42; nPerf = 1.0; pl = 0.30; pw = 0.34; oneSide = 1.0; gap = 0.10; }
  else if (g == 2) { band = 0.38; nPerf = 1.0; pl = 0.17; pw = 0.244; oneSide = 1.0; gap = 0.07; }
  else if (g == 4) { band = 0.153; nPerf = 8.0; pl = 0.055; pw = 0.0775; gap = 0.055; }
  else if (g == 5) { band = 0.27; nPerf = 5.0; pl = 0.086; pw = 0.12; gap = 0.05; }
  else if (g == 0) { band = 0.05; nPerf = 0.0; gap = 0.12; }
  band *= fh;
  float pitch = fh * (1.0 + gap);
  float m = a + 0.5 * pitch;
  float k = floor(m / pitch);
  float la = m - k * pitch - 0.5 * pitch;
  float px = 1.0 / u_res.y;
  // Couloir limé à la main : coins arrondis, bord à peine irrégulier.
  float wob = 0.0012 * fh * (sin(a * 61.0 / fh + 1.3) + 0.6 * sin(c * 47.0 / fh + 0.4) + 0.4 * sin((a + c) * 113.0 / fh));
  float dFrame = sdBox(vec2(c, la), vec2(0.5 * cw, 0.5 * fh), 0.03 * fh) + wob;
  bool neighbour = k != 0.0;
  dim = neighbour ? 0.78 : 1.0;
  float inImg = 1.0 - smoothstep(-px, px, dFrame);
  if (neighbour && u_over.w < 0.5) inImg = 0.0;
  vec2 fuv = vec2(c / cw + 0.5, la / fh + 0.5);
  uvTop = horiz ? vec2(fuv.y, fuv.x) : fuv;
  // Bord : base du film (noire sur une copie), trous des perforations, lumière hors du film.
  vec3 base = vec3(0.006, 0.0052, 0.0045);
  vec3 lightC = vec3(0.80, 0.79, 0.76);
  float outside = smoothstep(-px, px, abs(c) - (0.5 * cw + band));
  float hole = 0.0;
  if (nPerf > 0.0) {
    float step1 = pitch / nPerf;
    float pa = oneSide > 0.5 ? mod(m + 0.5 * pitch, pitch) - 0.5 * pitch : mod(m, step1) - 0.5 * step1;
    float acrossC = 0.5 * cw + band * 0.5;
    float pc = oneSide > 0.5 ? (c + acrossC) : (abs(c) - acrossC);
    float pwv = min(pw * fh, band * 0.8);
    float dp = sdBox(vec2(pc, pa), vec2(0.5 * pwv, 0.5 * pl * fh), 0.18 * min(pwv, pl * fh));
    hole = 1.0 - smoothstep(-px, px, dp);
  }
  col = mix(mix(base, lightC, hole), lightC, outside);
  return inImg;
}

void main() {
  vec2 uv = v_uv;
  float inImg = 1.0;
  float dim = 1.0;
  vec3 borderC = vec3(0.0);
  if (u_over.x > 0.5) {
    vec2 top = vec2(v_uv.x, u_yDown > 0.5 ? v_uv.y : 1.0 - v_uv.y);
    float asp = u_res.x / u_res.y;
    vec2 uvTop;
    inImg = overscanAt((top - 0.5) * vec2(asp, 1.0), asp, uvTop, borderC, dim);
    uvTop = clamp(uvTop, 0.0, 1.0);
    uv = vec2(uvTop.x, u_yDown > 0.5 ? uvTop.y : 1.0 - uvTop.y);
  }
  vec3 D = dAt(uv);
  if (u_acu.x > 0.0 || u_acu.w > 0.0) {
    vec2 t1 = u_texel * u_acu.y;
    vec2 t2 = u_texel * u_acu.z;
    vec3 r1 = (dAt(uv + vec2(t1.x, 0.0)) + dAt(uv - vec2(t1.x, 0.0)) + dAt(uv + vec2(0.0, t1.y)) + dAt(uv - vec2(0.0, t1.y))) * 0.25;
    vec3 r2 = (dAt(uv + t2) + dAt(uv - t2) + dAt(uv + vec2(t2.x, -t2.y)) + dAt(uv + vec2(-t2.x, t2.y))) * 0.25;
    vec3 Ds = mix(D, r1, u_acu.w);
    // Effet de bord du développement (liseré de Mackie) : sur la densité neutre, borné, pour ne
    // pas créer de franges colorées entre couches de Dmin différents.
    float edge = dot(Ds - r2, vec3(1.0 / 3.0));
    D = Ds + vec3(clamp(u_acu.x * edge, -0.12, 0.12));
  }
  D -= u_shift;
  vec3 uvw = clamp(D / ${LUT_B_MAX_D.toFixed(2)}, 0.0, 1.0);
  uvw = (uvw * (u_lutN - 1.0) + 0.5) / u_lutN;
  vec3 disp = texture(u_lutB, uvw).rgb;
  float y = dot(disp, vec3(0.2126, 0.7152, 0.0722));
  disp = max(vec3(0.0), vec3(y) + (disp - vec3(y)) * u_sat);
  vec2 pp = vec2(uv.x, u_yDown > 0.5 ? uv.y : 1.0 - uv.y) * u_res;
  int fr = int(u_dust.y);
  int sd = int(u_dust.z);
  if (u_dust.x > 0.0) {
    for (int i = 0; i < 16; i++) {
      int s = fr * 16 + i + sd * 7919;
      if (hashf(ivec2(s, 3), 11u) > u_dust.x * 0.3) continue;
      vec2 c = vec2(hashf(ivec2(s, 5), 13u), hashf(ivec2(s, 7), 17u)) * u_res;
      float rad = (0.8 + 3.5 * pow(hashf(ivec2(s, 9), 19u), 3.0)) * u_res.y / 1080.0;
      vec2 dd = pp - c;
      float stretch = 1.0 + 5.0 * step(0.85, hashf(ivec2(s, 13), 29u));
      dd = rot2(hashf(ivec2(s, 15), 31u) * 6.283) * dd;
      dd.x /= stretch;
      float m = 1.0 - smoothstep(0.55, 1.0, length(dd) / rad);
      bool white = hashf(ivec2(s, 11), 23u) > 0.3;
      disp = mix(disp, white ? vec3(0.9) : vec3(0.008), m * 0.85);
    }
  }
  if (u_dust.w > 0.0) {
    // Rayures : traits verticaux qui restent plusieurs images, dérivent un peu et se coupent.
    for (int i = 0; i < 5; i++) {
      float life = 8.0 + floor(h1(i, 41, 43u) * 50.0);
      int seg = int(floor((float(fr) + h1(i, 43, 47u) * life) / life));
      int sid = seg * 5 + i + sd * 131;
      if (h1(sid, 51, 53u) > u_dust.w * 0.28) continue;
      float x = h1(sid, 57, 59u) + 0.004 * sin(float(fr) * 0.21 + float(i)) + (h1(fr, i + 61, 67u) - 0.5) * 0.0006;
      float wpx = (0.5 + 1.3 * h1(sid, 71, 73u)) * u_res.y / 1080.0;
      float line = 1.0 - smoothstep(0.4, 1.0, abs(pp.x - x * u_res.x) / wpx);
      float yv = pp.y / u_res.y;
      float y0 = h1(sid, 89, 97u) * 0.6;
      float y1 = y0 + 0.4 + 0.6 * h1(sid, 101, 103u);
      float span = step(y0, yv) * step(yv, y1);
      float brk = mix(0.3, 1.0, step(0.3, h1(int(yv * 9.0), sid, 83u)));
      float m = line * span * brk;
      bool white = h1(sid, 107, 109u) > 0.45;
      disp = mix(disp, white ? disp + vec3(0.5, 0.55, 0.5) : disp * 0.12, m * 0.8);
    }
  }
  if (u_hair > 0.0) {
    // Cheveux pris dans le couloir : une courbe sombre accrochée à un bord, qui tremble un peu.
    vec2 qa = pp / u_res.y;
    float asp = u_res.x / u_res.y;
    for (int i = 0; i < 2; i++) {
      float life = 30.0 + floor(h1(i, 131, 137u) * 90.0);
      int seg = int(floor((float(fr) + h1(i, 139, 149u) * life) / life));
      int sid = seg * 3 + i + sd * 151;
      if (h1(sid, 157, 163u) > u_hair * 0.35) continue;
      int side = int(h1(sid, 167, 173u) * 4.0);
      float al = h1(sid, 179, 181u);
      vec2 A = side == 0 ? vec2(al * asp, 0.0) : (side == 1 ? vec2(asp, al) : (side == 2 ? vec2(al * asp, 1.0) : vec2(0.0, al)));
      vec2 inward = side == 0 ? vec2(0.0, 1.0) : (side == 1 ? vec2(-1.0, 0.0) : (side == 2 ? vec2(0.0, -1.0) : vec2(1.0, 0.0)));
      vec2 dir = rot2((h1(sid, 191, 193u) - 0.5) * 1.6) * inward;
      vec2 nrm = vec2(-dir.y, dir.x);
      float len = 0.08 + 0.22 * h1(sid, 197, 199u);
      float amp = 0.01 + 0.03 * h1(sid, 211, 223u);
      float freq = 1.0 + 3.0 * h1(sid, 227, 229u);
      float ph = h1(sid, 233, 239u) * 6.283;
      A += (vec2(h1(fr, i + 241, 251u), h1(fr, i + 257, 263u)) - 0.5) * 0.0015;
      float dmin = 1e3;
      vec2 prev = A;
      for (int k = 1; k <= 24; k++) {
        float t = float(k) / 24.0;
        vec2 cpt = A + dir * t * len + nrm * sin(t * freq * 3.14159 + ph) * amp * t;
        dmin = min(dmin, sdSeg(qa, prev, cpt));
        prev = cpt;
      }
      float wh = (0.9 + 1.2 * h1(sid, 269, 271u)) / 1080.0;
      float m = 1.0 - smoothstep(wh * 0.5, wh * 1.2, dmin);
      disp = mix(disp, vec3(0.006), m * 0.92);
    }
  }
  disp *= dim;
  vec3 film = l2s(disp);
  vec4 origA = texture(u_orig, uv);
  vec3 orig = origA.rgb;
  vec3 res = mix(orig, film, u_amount);
  if (u_over.x > 0.5) res = mix(l2s(borderC), res, inImg);
  int mode = int(u_bypass.x + 0.5);
  if (mode == 1 || (mode == 2 && v_uv.x < u_bypass.y) || (mode == 3 && v_uv.x < 0.5)) { origA = texture(u_orig, v_uv); res = origA.rgb; }
  // Moniteurs de Develop, sur l'image finale (après le film).
  if (u_monitor.x > 0.5) {
    res = falseColorIre(dot(clamp(res, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722)));
  } else if (u_monitor.y > 0.5) {
    float mxc = max(res.r, max(res.g, res.b));
    float mnc = min(res.r, min(res.g, res.b));
    if (mxc >= 0.992) res = vec3(1.0, 0.12, 0.12);
    else if (mnc <= 0.006) res = vec3(0.15, 0.45, 1.0);
  }
  // Les bords de pellicule sont opaques, même autour d'un calque transparent.
  float alpha = (u_over.x > 0.5 && mode == 0) ? mix(1.0, origA.a, inImg) : origA.a;
  o_color = vec4(clamp(res, 0.0, 1.0), alpha);
}`;

const OPTICS_FS = `${HEAD}
uniform sampler2D u_exp;
uniform sampler2D u_orig;
uniform float u_amount;
uniform vec2 u_bypass;
uniform float u_headroom;
// Inverse de la reconstruction des hautes lumières de la passe scène : une image que l'optique ne
// touche pas ressort identique ; la lumière ajoutée au-delà du blanc est roulée en douceur.
float expandMax(float m) {
  float t = clamp((m - 0.55) / 0.45, 0.0, 1.0);
  float s = t * t * (3.0 - 2.0 * t);
  return m * exp2(u_headroom * s * s);
}
void main() {
  vec3 e = decS(texture(u_exp, v_uv).rgb);
  float mp = max(e.r, max(e.g, e.b));
  vec3 lin = e;
  float top = expandMax(1.0);
  if (mp > 0.55 && mp <= top) {
    float lo = 0.55, hi = 1.0;
    for (int i = 0; i < 18; i++) {
      float mid = 0.5 * (lo + hi);
      if (expandMax(mid) < mp) lo = mid; else hi = mid;
    }
    lin = e * (0.5 * (lo + hi)) / mp;
  } else if (mp > top) {
    float over = (mp - top) / top;
    lin = e / mp * (1.0 + 0.25 * (1.0 - exp(-over * 2.0)));
  }
  vec3 film = l2s(min(lin, vec3(1.0)));
  vec4 origA = texture(u_orig, v_uv);
  vec3 orig = origA.rgb;
  vec3 res = mix(orig, film, u_amount);
  int mode = int(u_bypass.x + 0.5);
  if (mode == 1 || (mode == 2 && v_uv.x < u_bypass.y) || (mode == 3 && v_uv.x < 0.5)) res = orig;
  o_color = vec4(clamp(res, 0.0, 1.0), origA.a);
}`;

const COPY_FS = `${HEAD}
uniform sampler2D u_src;
void main() {
  vec4 c = texture(u_src, v_uv);
  o_color = vec4(clamp(c.rgb, 0.0, 1.0), clamp(c.a, 0.0, 1.0));
}`;

export const FILM_SHADERS = Object.freeze({ VS, SCENE_FS, DOWN_FS, UP_FS, COMP_FS, NEG_FS, PRINT_FS, OPTICS_FS, COPY_FS });

function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Shader film : ${log}`);
    }
    return sh;
}

function makeProgram(gl, fs) {
    const p = gl.createProgram();
    const v = compileShader(gl, gl.VERTEX_SHADER, VS);
    const f = compileShader(gl, gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Programme film : ${gl.getProgramInfoLog(p)}`);
    const locs = new Map();
    return {
        p,
        u(name) {
            if (!locs.has(name)) locs.set(name, gl.getUniformLocation(p, name));
            return locs.get(name);
        },
    };
}

const UNIT = { lutA: 8, lutB: 9, t0: 10, t1: 11, t2: 12 };

/** Nombre de niveaux de pyramide pour une image `w × h`. */
export function pyramidLevelsFor(w, h) {
    return Math.max(1, Math.min(9, Math.floor(Math.log2(Math.max(2, Math.min(w, h)))) - 3));
}

/** Le réglage film fait-il quelque chose ? (sinon l'hôte peut garder son rendu habituel). */
export function filmSettingsActive(settings) {
    if (!settings || !settings.enabled) return false;
    return Number(settings.amount ?? 1) > 0;
}

/**
 * Crée le moteur dans le contexte WebGL2 `gl` (celui de l'hôte).
 * @returns {{ floatTargets: boolean, inputTarget(w:number,h:number):{framebuffer:WebGLFramebuffer, texture:WebGLTexture}, setInputSource(src:TexImageSource|Uint8Array|Uint8ClampedArray, w?:number, h?:number):void, render(settings:object, opts?:object):void, lastModel():object|null, dispose():void }}
 */
export function createFilmEngine(gl, { lutSize = 33 } = {}) {
    if (!gl || typeof gl.texImage3D !== 'function') throw new Error('Kaona Film : WebGL2 requis');
    const floatTargets = Boolean(gl.getExtension('EXT_color_buffer_float'));
    const P = {
        scene: makeProgram(gl, SCENE_FS),
        down: makeProgram(gl, DOWN_FS),
        up: makeProgram(gl, UP_FS),
        comp: makeProgram(gl, COMP_FS),
        neg: makeProgram(gl, NEG_FS),
        print: makeProgram(gl, PRINT_FS),
        optics: makeProgram(gl, OPTICS_FS),
        copy: makeProgram(gl, COPY_FS),
    };
    const vao = gl.createVertexArray();
    const enc = floatTargets ? 0 : 1;

    const make3d = () => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + UNIT.lutA);
        gl.bindTexture(gl.TEXTURE_3D, t);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return t;
    };
    const lutA = make3d();
    const lutB = make3d();

    const makeTarget = (w, h, { float = floatTargets, mips = false } = {}) => {
        const tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + UNIT.t0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
        gl.texStorage2D(gl.TEXTURE_2D, levels, float ? gl.RGBA16F : gl.RGBA8, w, h);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fb, w, h, levels };
    };
    const freeTarget = (t) => {
        if (!t) return;
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
    };

    let input = null;
    let T = null; // cibles intermédiaires à la taille de l'entrée
    let model = null;
    let modelKey = '';

    const ensureInput = (w, h) => {
        if (input && input.w === w && input.h === h) return input;
        freeTarget(input);
        input = makeTarget(w, h, { float: false, mips: true });
        return input;
    };

    const ensureTargets = (w, h) => {
        if (T && T.w === w && T.h === h) return T;
        if (T) {
            [T.scene, T.exp, T.dens, ...T.down, ...T.up].forEach(freeTarget);
        }
        const levels = pyramidLevelsFor(w, h);
        const down = [null];
        const up = [null];
        for (let k = 1; k <= levels; k++) {
            const lw = Math.max(1, Math.ceil(w / 2 ** k));
            const lh = Math.max(1, Math.ceil(h / 2 ** k));
            down.push(makeTarget(lw, lh));
            up.push(makeTarget(lw, lh));
        }
        T = { w, h, levels, scene: makeTarget(w, h), exp: makeTarget(w, h), dens: makeTarget(w, h), down, up };
        return T;
    };

    const bind2d = (unit, tex) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
    };
    const drawTo = (target, w, h) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const uploadLuts = (m) => {
        const a = bakeNegativeLut(m, lutSize);
        const b = bakePrintLut(m, lutSize);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.activeTexture(gl.TEXTURE0 + UNIT.lutA);
        gl.bindTexture(gl.TEXTURE_3D, lutA);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, lutSize, lutSize, lutSize, 0, gl.RGBA, gl.FLOAT, a);
        gl.activeTexture(gl.TEXTURE0 + UNIT.lutB);
        gl.bindTexture(gl.TEXTURE_3D, lutB);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, lutSize, lutSize, lutSize, 0, gl.RGBA, gl.FLOAT, b);
    };

    /** Pyramide : descente (préfiltre au 1er niveau) puis remontée pondérée. Renvoie la cible du niveau 1. */
    const runPyramid = (srcTex, srcW, srcH, pre, preP, weights, edge) => {
        const L = T.levels;
        gl.useProgram(P.down.p);
        gl.uniform1f(P.down.u('u_enc'), enc);
        gl.uniform1i(P.down.u('u_src'), UNIT.t0);
        gl.uniform1i(P.down.u('u_edge'), edge);
        gl.uniform4f(P.down.u('u_preP'), preP[0] || 0, preP[1] || 0, 0, 0);
        let sw = srcW;
        let sh = srcH;
        let src = srcTex;
        for (let k = 1; k <= L; k++) {
            const dst = T.down[k];
            gl.uniform1i(P.down.u('u_pre'), k === 1 ? pre : 0);
            gl.uniform2f(P.down.u('u_texel'), 1 / sw, 1 / sh);
            bind2d(UNIT.t0, src);
            drawTo(dst.fb, dst.w, dst.h);
            src = dst.tex;
            sw = dst.w;
            sh = dst.h;
        }
        gl.useProgram(P.up.p);
        gl.uniform1f(P.up.u('u_enc'), enc);
        gl.uniform1i(P.up.u('u_cur'), UNIT.t0);
        gl.uniform1i(P.up.u('u_low'), UNIT.t1);
        for (let k = L; k >= 1; k--) {
            const dst = T.up[k];
            const w = weights[k] || [0, 0, 0];
            gl.uniform3f(P.up.u('u_w'), w[0], w[1], w[2]);
            gl.uniform1i(P.up.u('u_hasLow'), k < L ? 1 : 0);
            if (k < L) {
                gl.uniform2f(P.up.u('u_lowTexel'), 1 / T.up[k + 1].w, 1 / T.up[k + 1].h);
                bind2d(UNIT.t1, T.up[k + 1].tex);
            } else {
                bind2d(UNIT.t1, null);
            }
            bind2d(UNIT.t0, T.down[k].tex);
            drawTo(dst.fb, dst.w, dst.h);
        }
        return T.up[1];
    };

    return {
        floatTargets,
        /** Cible où l'hôte dessine son image (RGBA8 avec mipmaps), à la taille voulue. */
        inputTarget(w, h) {
            const t = ensureInput(Math.max(1, w | 0), Math.max(1, h | 0));
            return { framebuffer: t.fb, texture: t.tex, width: t.w, height: t.h };
        },
        /**
         * Charge une source dans l'entrée. Source DOM (image, vidéo, canevas, ImageBitmap) : retournée
         * comme WebGL l'attend. Tableau RGBA (lignes de haut en bas) : `w`, `h` requis, rendre ensuite
         * avec `yDown: true` puis relire avec readPixels (lignes de haut en bas).
         */
        setInputSource(src, w, h) {
            const isArray = ArrayBuffer.isView(src);
            const sw = isArray ? w : (src.videoWidth || src.naturalWidth || src.width);
            const sh = isArray ? h : (src.videoHeight || src.naturalHeight || src.height);
            const t = ensureInput(sw, sh);
            gl.activeTexture(gl.TEXTURE0 + UNIT.t0);
            gl.bindTexture(gl.TEXTURE_2D, t.tex);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            if (isArray) {
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                const data = src instanceof Uint8Array ? src : new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, data);
            } else {
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            }
        },
        /** Copie une texture de l'hôte (n'importe quel format filtrable) dans l'entrée, à sa taille. */
        setInputTexture(tex, w, h) {
            const t = ensureInput(Math.max(1, w | 0), Math.max(1, h | 0));
            gl.useProgram(P.copy.p);
            gl.uniform1f(P.copy.u('u_enc'), 0);
            gl.uniform1i(P.copy.u('u_src'), UNIT.t0);
            bind2d(UNIT.t0, tex);
            gl.bindVertexArray(vao);
            drawTo(t.fb, t.w, t.h);
            bind2d(UNIT.t0, null);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindVertexArray(null);
        },
        lastModel: () => model,
        /**
         * Enchaîne les passes. `opts` : target (framebuffer, null = canevas), targetWidth/Height,
         * frame (numéro d'image), time (s), yDown, bypass { mode: 0..3, pos }.
         */
        render(rawSettings, opts = {}) {
            if (!input) return;
            const s = normalizeFilmSettings(rawSettings);
            const w = input.w;
            const h = input.h;
            ensureTargets(w, h);
            const key = filmLutKey(s);
            if (!model || key !== modelKey) {
                model = buildFilmModel(s);
                modelKey = key;
                uploadLuts(model);
            }
            const stock = model.stock;
            const gauge = getFilmGauge(s.gauge);
            const frame = Math.max(0, Math.floor(Number(opts.frame) || 0));
            const time = Number(opts.time) || 0;
            const yDown = opts.yDown ? 1 : 0;

            // Entrée : mipmaps (flou de champ, verre)
            gl.activeTexture(gl.TEXTURE0 + UNIT.t0);
            gl.bindTexture(gl.TEXTURE_2D, input.tex);
            gl.generateMipmap(gl.TEXTURE_2D);

            gl.bindVertexArray(vao);
            gl.disable(gl.BLEND);
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.SCISSOR_TEST);

            // 1. Scène
            const weave = gateWeaveAt(frame, { amount: s.weave, seed: s.seed, gaugeWeave: gauge.weave });
            const flick = flickerGainAt(frame, { amount: s.flicker, seed: s.seed });
            const breath = breathAt(frame, { amount: s.breath, seed: s.seed });
            const wb = whiteBalanceGains(stock, s);
            const g = Math.pow(2, s.exposure) * flick * breath.exposure;
            const lens = lensResponse(s.lens);
            const glass = glassUniforms(s.glass, time);
            gl.useProgram(P.scene.p);
            const U = P.scene.u;
            gl.uniform1f(U('u_enc'), enc);
            gl.uniform1i(U('u_in'), UNIT.t0);
            gl.uniform1f(U('u_aspect'), w / h);
            gl.uniform1f(U('u_yDown'), yDown);
            gl.uniform1f(U('u_maxLod'), input.levels - 1);
            gl.uniform1f(U('u_headroom'), s.headroom);
            gl.uniform3f(U('u_gain'), g * wb[0], g * wb[1], g * wb[2]);
            gl.uniform4f(U('u_weave'), weave.dx, weave.dy, weave.rot, weave.scale);
            gl.uniform1i(U('u_lensOn'), lens ? 1 : 0);
            if (lens) {
                gl.uniform4f(U('u_lensK'), lens.k1, lens.k2, lens.ca, lens.field);
                gl.uniform4f(U('u_lensV'), lens.vignette, lens.falloff, lens.coma, 0);
                gl.uniform3f(U('u_lensCast'), lens.cast[0], lens.cast[1], lens.cast[2]);
                gl.uniform2f(U('u_lensC'), lens.center[0], lens.center[1]);
            } else {
                gl.uniform2f(U('u_lensC'), 0.5, 0.5);
            }
            gl.uniform3f(U('u_vig'), s.vignette.amount, s.vignette.size, s.vignette.softness);
            gl.uniform1i(U('u_glass'), glass ? glass.code : 0);
            if (glass) {
                gl.uniform4f(U('u_gA'), ...glass.a);
                gl.uniform4f(U('u_gB'), ...glass.b);
                gl.uniform4f(U('u_gC'), ...glass.c);
                gl.uniform1f(U('u_time'), time);
            }
            bind2d(UNIT.t0, input.tex);
            drawTo(T.scene.fb, w, h);

            // 2. Diffusion (+ bloom de l'objectif)
            const L = T.levels;
            const diff = diffusionResponse(s.diffusion, h, L);
            let frac = diff ? diff.fraction : 0;
            let weights = diff ? diff.weights.slice() : new Array(L + 1).fill(0);
            let absorb = diff ? diff.absorb * diff.fraction : 0;
            let hl = diff ? diff.highlights : 0.3;
            if (lens && lens.bloom.f > 0) {
                const wl = pyramidWeightsForRadius(lens.bloom.r * h, L);
                const tot = frac + lens.bloom.f;
                weights = weights.map((v, k) => (v * frac + wl[k] * lens.bloom.f) / tot);
                frac = tot;
            }
            absorb = frac > 0 ? absorb / frac : 0;
            let expTex = T.scene.tex;
            if (frac > 0.0005) {
                const edge = { extend: 0, mirror: 1, black: 2 }[diff?.edges] ?? 0;
                const up1 = runPyramid(T.scene.tex, w, h, 1, [hl], weights.map((v) => [v, v, v]), edge);
                gl.useProgram(P.comp.p);
                gl.uniform1f(P.comp.u('u_enc'), enc);
                gl.uniform1i(P.comp.u('u_scene'), UNIT.t0);
                gl.uniform1i(P.comp.u('u_blur'), UNIT.t1);
                gl.uniform1f(P.comp.u('u_w0'), weights[0]);
                gl.uniform2f(P.comp.u('u_frac'), Math.min(0.95, frac), absorb);
                bind2d(UNIT.t0, T.scene.tex);
                bind2d(UNIT.t1, up1.tex);
                drawTo(T.exp.fb, w, h);
                expTex = T.exp.tex;
            }

            const tw = opts.targetWidth || w;
            const th = opts.targetHeight || h;
            const by = opts.bypass || {};
            const finish = () => {
                bind2d(UNIT.t0, null);
                bind2d(UNIT.t1, null);
                gl.activeTexture(gl.TEXTURE0);
                gl.bindVertexArray(null);
            };

            // Plugins optiques seuls : retour direct à l'écran, sans négatif ni tirage.
            if (s.opticsOnly) {
                gl.useProgram(P.optics.p);
                gl.uniform1f(P.optics.u('u_enc'), enc);
                gl.uniform1i(P.optics.u('u_exp'), UNIT.t0);
                gl.uniform1i(P.optics.u('u_orig'), UNIT.t1);
                gl.uniform1f(P.optics.u('u_amount'), s.amount);
                gl.uniform1f(P.optics.u('u_headroom'), s.headroom);
                gl.uniform2f(P.optics.u('u_bypass'), Number(by.mode) || 0, Number(by.pos ?? 0.5));
                bind2d(UNIT.t0, expTex);
                bind2d(UNIT.t1, input.tex);
                drawTo(opts.target ?? null, tw, th);
                finish();
                return;
            }

            // 3. Halation
            const hp = halationParams(model, h, s);
            const halOn = hp.amount > 0.001;
            let haloTex = null;
            if (halOn) {
                const wr = pyramidWeightsForRadius(hp.radiusPx[0], L);
                const wg = pyramidWeightsForRadius(hp.radiusPx[1], L);
                const wa = pyramidWeightsForRadius(hp.auraRadiusPx, L);
                // Le niveau 0 (sans flou) n'existe pas dans la pyramide : reporté sur le niveau 1.
                const hw = [];
                for (let k = 0; k <= L; k++) hw.push([wr[k], wg[k], wa[k]]);
                for (let c = 0; c < 3; c++) hw[1][c] += hw[0][c];
                haloTex = runPyramid(expTex, w, h, 2, [hp.threshold], hw, 0).tex;
            }

            // 4. Négatif + grain
            const gp = grainParams(model, h, s);
            const seed = grainSeedAt(frame, { seed: s.seed, animate: s.grain.animate });
            const spec = spectralMatrixFor(stock, s);
            gl.useProgram(P.neg.p);
            const N = P.neg.u;
            gl.uniform1f(N('u_enc'), enc);
            gl.uniform1i(N('u_exp'), UNIT.t0);
            gl.uniform1i(N('u_halo'), UNIT.t1);
            gl.uniform1i(N('u_lutA'), UNIT.lutA);
            gl.uniform1f(N('u_lutN'), lutSize);
            gl.uniform2f(N('u_lutDom'), LUT_A_STOPS.min, LUT_A_STOPS.max);
            // GLSL : colonnes. spec[i][j] = ligne i → transposer.
            gl.uniformMatrix3fv(N('u_spec'), false, new Float32Array([
                spec[0][0], spec[1][0], spec[2][0],
                spec[0][1], spec[1][1], spec[2][1],
                spec[0][2], spec[1][2], spec[2][2],
            ]));
            gl.uniform1i(N('u_halOn'), halOn ? 1 : 0);
            gl.uniform4f(N('u_hal'), hp.amount * 0.38, hp.warmth, hp.aura * 0.08, hp.mono ? 1 : 0);
            const grainOn = gp.amount > 0.001;
            gl.uniform1f(N('u_grainOn'), grainOn ? 1 : 0);
            gl.uniform4f(N('u_grainA'), gp.amount, gp.roughness, gp.chroma, 1 / gp.aspect);
            gl.uniform3f(N('u_grainRms'), ...gp.rms);
            gl.uniform3f(N('u_grainSize'), ...gp.sizePx);
            gl.uniform3f(N('u_zones'), gp.zones.shadows, gp.zones.mids, gp.zones.highlights);
            gl.uniform2f(N('u_grainSeed'), seed[0], seed[1]);
            gl.uniform3f(N('u_dmin'), ...model.dmin);
            bind2d(UNIT.t0, expTex);
            bind2d(UNIT.t1, haloTex || expTex);
            drawTo(T.dens.fb, w, h);

            // 5. Tirage
            const mpp = (gauge.heightMm * 1000) / h;
            const sharpPx = (stock.sharpness || 3) / mpp;
            const acut = (stock.acutance || 0) * s.acutance;
            const shift = printerLightShift(s).map((v, i) => v + breath.shift[i]);
            gl.useProgram(P.print.p);
            const R = P.print.u;
            gl.uniform1f(R('u_enc'), enc);
            gl.uniform1i(R('u_dens'), UNIT.t0);
            gl.uniform1i(R('u_orig'), UNIT.t1);
            gl.uniform1i(R('u_lutB'), UNIT.lutB);
            gl.uniform1f(R('u_lutN'), lutSize);
            gl.uniform3f(R('u_shift'), ...shift);
            gl.uniform4f(R('u_acu'), acut * 0.6, Math.max(1, sharpPx), Math.max(2, sharpPx * 3.5), Math.min(0.5, sharpPx * 0.35));
            gl.uniform2f(R('u_texel'), 1 / w, 1 / h);
            gl.uniform2f(R('u_res'), w, h);
            gl.uniform1f(R('u_sat'), s.saturation);
            gl.uniform1f(R('u_amount'), s.amount);
            gl.uniform2f(R('u_bypass'), Number(by.mode) || 0, Number(by.pos ?? 0.5));
            gl.uniform4f(R('u_dust'), s.dust, frame, s.seed, s.scratches);
            gl.uniform1f(R('u_hair'), s.hair);
            const mon = opts.monitor || {};
            gl.uniform2f(R('u_monitor'), mon.falseColor ? 1 : 0, mon.clipping ? 1 : 0);
            gl.uniform4f(R('u_over'), s.overscan.on ? 1 : 0, s.overscan.scale, overscanGaugeCode(s.gauge), s.overscan.neighbours ? 1 : 0);
            gl.uniform1f(R('u_yDown'), yDown);
            bind2d(UNIT.t0, T.dens.tex);
            bind2d(UNIT.t1, input.tex);
            drawTo(opts.target ?? null, tw, th);
            // État rendu à l'hôte : texture 0 active, pas de VAO.
            finish();
        },
        dispose() {
            freeTarget(input);
            if (T) [T.scene, T.exp, T.dens, ...T.down, ...T.up].forEach(freeTarget);
            input = null;
            T = null;
            gl.deleteTexture(lutA);
            gl.deleteTexture(lutB);
            gl.deleteVertexArray(vao);
            Object.values(P).forEach((p) => gl.deleteProgram(p.p));
        },
    };
}

/**
 * Processeur autonome (canevas hors écran) : applique le film à un tableau RGBA (Edit) ou à une
 * source DOM. L'alpha d'origine est conservé.
 */
export function createFilmProcessor() {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) return null;
    const engine = createFilmEngine(gl);
    let out = null;
    const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return {
        engine,
        gl,
        canvas,
        maxSize,
        /** `rgba` : lignes de haut en bas. Renvoie un nouveau Uint8ClampedArray de même taille. */
        processRgba(rgba, w, h, settings, opts = {}) {
            if (w > maxSize || h > maxSize) throw new Error(`Image trop grande pour le GPU (${w}×${h}, max ${maxSize})`);
            engine.setInputSource(rgba, w, h);
            if (!out || out.w !== w || out.h !== h) {
                if (out) { gl.deleteTexture(out.tex); gl.deleteFramebuffer(out.fb); }
                const tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
                const fb = gl.createFramebuffer();
                gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
                out = { tex, fb, w, h };
            }
            engine.render(settings, { ...opts, target: out.fb, targetWidth: w, targetHeight: h, yDown: true });
            const px = new Uint8ClampedArray(w * h * 4);
            gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            // Alpha d'origine, sauf avec les bords de pellicule (opaques, dessinés par le moteur).
            if (!settings?.overscan?.on) for (let i = 3; i < px.length; i += 4) px[i] = rgba[i];
            return px;
        },
        dispose() {
            if (out) { gl.deleteTexture(out.tex); gl.deleteFramebuffer(out.fb); }
            engine.dispose();
        },
    };
}

let sharedProcessor = null;
/** Processeur partagé (créé à la demande), pour les filtres d'Edit. */
export function getSharedFilmProcessor() {
    if (!sharedProcessor) sharedProcessor = createFilmProcessor();
    return sharedProcessor;
}
