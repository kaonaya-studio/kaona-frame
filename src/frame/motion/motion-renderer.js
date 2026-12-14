// Rendu temps réel de l'onglet Motion (socle ex-Kaona Create) : une source vidéo ou image passe
// dans un seul shader WebGL2 qui applique, dans l'ordre :
//   1. une LUT 3D `.cube` (texture 3D, interpolation trilinéaire matérielle) avec un dosage ;
//   2. un bloom (lueur des hautes lumières, fusion « écran ») ;
//   3. une halation (frange rouge du film autour des hautes lumières) ;
//   4. un grain argentique renouvelé à cadence fixe.
// S'y ajoutent les effets de motion-effects.js :
//   - glitch : tranches horizontales décalées par à-coups, avec séparation RVB ;
//   - écran cathodique chaud : l'image passe par une trame de luminophores RVB en quinconce,
//     chaque point garde la couleur de sa cellule et bave une lueur chaude, bords légèrement
//     décalés en couleur et vignettage, comme un vieux tube ;
//   - tunnel : l'image tapisse l'intérieur d'un tube sans fin qui tourne et avance, avec un
//     flou radial (zoom) qui donne le rendu doux et lumineux des tunnels de VJing ;
//   - calque de détection (cadres, étiquettes) dessiné en 2D et superposé en fin de chaîne.
// Les formules du bloom, de la halation et du grain reprennent celles de Kaona Create
// (`effects.js`, `engine.js`), avec un flou à 24 échantillons en une passe au lieu du flou
// séparé en deux passes de Create : suffisant pour l'aperçu, à reprendre pour l'export.

import { createFilmEngine } from '../../render/film/film-engine.js';
import { filmSettingsForLook, getFilmLook } from '../../render/film/film-looks.js';
import { normalizeFilmSettings } from '../../render/film/film-model.js';
import { frameIndexAt } from '../../render/film/film-motion.js';

const VERT = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform sampler3D u_lut;
uniform float u_hasLut;
uniform float u_lutMix;
uniform vec2 u_res;
uniform float u_time;
uniform float u_bloom;
uniform float u_halation;
uniform float u_grain;
uniform vec2 u_fit; // part de l'image occupée par la source (≤ 1 sur chaque axe) : bandes noires sinon
uniform float u_glitch;
uniform float u_crt;
uniform float u_crtDot; // pas de la trame, en pixels pour une sortie de 1080 de haut
uniform sampler2D u_overlay;
uniform float u_hasOverlay;
uniform float u_tunnel;
uniform float u_tunnelSpeed;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
uint pcgHash(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float ihash(vec2 p, float k) {
  uvec3 v = uvec3(ivec3(int(floor(p.x)) + 65536, int(floor(p.y)) + 65536, int(floor(k))));
  return float(pcgHash(v.x ^ pcgHash(v.y ^ pcgHash(v.z)))) / 4294967295.0;
}
vec3 srcColor(vec2 uv) {
  vec2 s = (uv - 0.5) / u_fit + 0.5;
  if (any(lessThan(s, vec2(0.0))) || any(greaterThan(s, vec2(1.0)))) return vec3(0.0);
  return texture(u_tex, s).rgb;
}
vec3 grade(vec3 c) {
  if (u_hasLut < 0.5) return c;
  vec3 g = texture(u_lut, clamp(c, 0.0, 1.0)).rgb;
  return mix(c, g, u_lutMix);
}
// Hautes lumières seules (seuil doux), comme le préfiltre du flou de Create.
vec2 mirrorUv(vec2 t) { return 1.0 - abs(1.0 - mod(t, 2.0)); }

// Tunnel : coordonnées polaires (angle, 1 / distance au centre) qui défilent avec le temps.
// La texture est lue en miroir : pas de couture, même au raccord de l'angle.
vec3 tunnelTap(vec2 p, float t) {
  float r = max(length(p), 1e-3);
  float a = atan(p.y, p.x) / 6.28318;
  vec2 tc = vec2(a * 2.0 + t * 0.05 + 0.03 / r, 0.32 / r + t * 0.35);
  // Lecture dans une version réduite de l'image (mipmap) : parois douces, sans détails nets.
  return grade(textureLod(u_tex, mirrorUv(tc), 3.5).rgb);
}
vec2 tunnelP(vec2 uv) { return (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); }
// Cœur lumineux : au fond du tube, 1 / distance varie trop vite pour être échantillonné
// proprement (anneaux crénelés), on le remplace par une lueur chaude.
vec3 tunnelCore(vec3 c, float r0) {
  float core = 1.0 - smoothstep(0.02, 0.3, r0);
  return mix(c * (0.85 + 0.15 * smoothstep(0.0, 0.6, r0)), c * 0.45 + vec3(1.0, 0.9, 0.76) * 0.85, core * 0.85);
}
// Couleur de la scène en un point : la source étalonnée, ou le tunnel dosé par u_tunnel.
vec3 scene(vec2 uv) {
  vec3 c = grade(srcColor(uv));
  if (u_tunnel <= 0.0) return c;
  vec2 p = tunnelP(uv);
  return mix(c, tunnelCore(tunnelTap(p, u_time * u_tunnelSpeed), length(p)), u_tunnel);
}
// Tunnel affiché : 12 échantillons qui se rapprochent du centre en tournant légèrement,
// soit un flou de zoom et de rotation, pour le rendu doux des tunnels de VJing.
vec3 tunnelLook(vec2 uv) {
  vec2 p = tunnelP(uv);
  float t = u_time * u_tunnelSpeed;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float ang = (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0) * fi * 0.012;
    vec2 q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * p * (1.0 - fi * 0.035);
    acc += tunnelTap(q, t);
  }
  return tunnelCore(acc / 12.0, length(p));
}

vec3 bright(vec2 uv, float threshold, float knee) {
  vec3 c = scene(uv);
  float l = luma(c);
  return c * smoothstep(threshold - knee, threshold + knee, l);
}
vec3 glow(vec2 uv, float radiusPx, float threshold, float knee) {
  vec2 px = radiusPx / u_res;
  vec3 acc = bright(uv, threshold, knee) * 0.5;
  float wsum = 0.5;
  for (int ring = 1; ring <= 3; ring++) {
    float r = float(ring) / 3.0;
    float w = 1.0 - r * 0.6;
    for (int i = 0; i < 8; i++) {
      float a = (float(i) + float(ring) * 0.37) * 0.785398;
      acc += bright(uv + vec2(cos(a), sin(a)) * px * r, threshold, knee) * w;
      wsum += w;
    }
  }
  return acc / wsum;
}

// Glitch : à 12 à-coups par seconde, quelques bandes horizontales glissent latéralement.
vec2 glitchUv(vec2 uv, out float hit) {
  hit = 0.0;
  if (u_glitch <= 0.0) return uv;
  float tick = floor(u_time * 12.0);
  float bands = 6.0 + floor(ihash(vec2(tick, 3.0), 11.0) * 26.0);
  float band = floor(uv.y * bands);
  float r = ihash(vec2(band, tick), 17.0);
  // Par moments (un à-coup sur trois environ), plus rien ne bouge : le glitch reste ponctuel.
  float burst = step(0.62, ihash(vec2(tick, 9.0), 5.0));
  if (r > 1.0 - 0.32 * u_glitch * (0.35 + burst)) {
    hit = 1.0;
    float shift = (ihash(vec2(band, tick), 23.0) - 0.5) * 0.16 * u_glitch;
    uv.x += shift;
  }
  return uv;
}

// Trame de luminophores : trois points R, V, B par cellule, rangées décalées d'une demi-cellule.
vec3 crtLook(vec2 uv) {
  float pitch = max(2.0, u_crtDot * u_res.y / 1080.0);
  vec2 frag = uv * u_res;
  float row = floor(frag.y / pitch);
  float cx = frag.x / pitch + mod(row, 2.0) * 0.5;
  vec2 cell = vec2(floor(cx), row);
  // Couleur prise au centre de la cellule : l'image devient une mosaïque de points.
  vec2 center = vec2((cell.x + 0.5 - mod(row, 2.0) * 0.5) * pitch, (row + 0.5) * pitch) / u_res;
  vec2 d = center - 0.5;
  float edge = dot(d, d);
  // Convergence imparfaite du tube : rouge et bleu s'écartent un peu vers les bords.
  vec2 ca = d * edge * 0.035;
  vec3 c = vec3(scene(center + ca).r, scene(center).g, scene(center - ca).b);
  float sub = fract(cx) * 3.0;
  float idx = floor(sub);
  vec2 local = vec2(fract(sub) - 0.5, fract(frag.y / pitch) - 0.5);
  float dotShape = exp(-(local.x * local.x * 9.0 + local.y * local.y * 7.0));
  vec3 mask = vec3(idx < 0.5 ? 1.0 : 0.12, (idx > 0.5 && idx < 1.5) ? 1.0 : 0.12, idx > 1.5 ? 1.0 : 0.12) * dotShape;
  vec3 lit = c * mask * 2.6;
  // Lueur des luminophores : chaque point bave doucement, teinte chaude.
  vec3 halo = glow(uv, pitch * 2.2, 0.32, 0.2) * vec3(1.0, 0.86, 0.66) * 0.7;
  vec3 col = 1.0 - (1.0 - lit) * (1.0 - clamp(halo, 0.0, 1.0));
  col *= vec3(1.04, 0.97, 0.86); // chaleur du verre
  col *= 1.0 - smoothstep(0.18, 0.55, edge) * 0.55; // vignettage du tube
  return col;
}

void main() {
  float glitchHit;
  vec2 uv = glitchUv(v_uv, glitchHit);
  vec3 base = grade(srcColor(uv));
  if (u_tunnel > 0.0) {
    base = mix(base, tunnelLook(uv), u_tunnel);
  }
  if (glitchHit > 0.5) {
    // Séparation RVB et légère dominante violette sur les tranches décalées.
    float sp = 0.012 * u_glitch;
    base = vec3(scene(uv + vec2(sp, 0.0)).r, base.g, scene(uv - vec2(sp, 0.0)).b);
    base = mix(base, base * vec3(0.85, 0.7, 1.25), 0.35 * u_glitch);
  }
  if (u_crt > 0.0) {
    base = mix(base, crtLook(uv), u_crt);
  }
  if (u_bloom > 0.0) {
    vec3 g = glow(uv, u_res.y * 0.045, 0.6, 0.2) * u_bloom;
    base = 1.0 - (1.0 - base) * (1.0 - clamp(g, 0.0, 1.0)) + max(g - 1.0, 0.0) * 0.25;
  }
  if (u_halation > 0.0) {
    float h = luma(glow(uv, u_res.y * 0.03, 0.55, 0.25));
    float spare = 1.0 - 0.6 * smoothstep(0.55, 1.0, luma(base));
    vec3 fringe = vec3(1.0, 0.231, 0.114) * h * u_halation * spare;
    base = base + fringe * (1.0 - base * 0.5);
  }
  if (u_hasOverlay > 0.5) {
    // Calque de détection : suit le même décalage de glitch que l'image.
    vec4 ov = texture(u_overlay, uv);
    base = mix(base, ov.rgb, ov.a); // texture non prémultipliée (UNPACK_PREMULTIPLY_ALPHA désactivé)
  }
  if (u_grain > 0.0) {
    float f = floor(u_time * 24.0);
    vec2 cell = floor(gl_FragCoord.xy / max(1.0, 1.2 * u_res.y / 1080.0));
    float g = (ihash(cell, f * 8.0) + ihash(cell, f * 8.0 + 1.0) + ihash(cell, f * 8.0 + 2.0)) / 3.0 - 0.5;
    float l = luma(base);
    float response = 1.0 - pow(abs(l - 0.5) * 2.0, 2.0) * 0.6;
    base = base + vec3(g) * 1.7 * u_grain * response;
  }
  outColor = vec4(clamp(base, 0.0, 1.0), 1.0);
}`;

function compile(gl, type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Shader Motion : ${log}`);
    }
    return sh;
}

export const MOTION_SHADER_SOURCES = Object.freeze({ vertex: VERT, fragment: FRAG });

/** Convertit une `CubeLUT` (RGBA float, R le plus rapide) en octets RGBA8 pour une texture 3D. */
export function cubeLutToRgba8(lut) {
    const n = lut.dimension;
    const out = new Uint8Array(n * n * n * 4);
    for (let i = 0; i < n * n * n; i++) {
        out[i * 4] = Math.round(Math.min(1, Math.max(0, lut.data[i * 4])) * 255);
        out[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, lut.data[i * 4 + 1])) * 255);
        out[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, lut.data[i * 4 + 2])) * 255);
        out[i * 4 + 3] = 255;
    }
    return out;
}

/** Part de la sortie occupée par une source de `srcW × srcH` (contenue, sans déformation). */
export function computeFit(srcW, srcH, dstW, dstH) {
    if (!(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0)) return [1, 1];
    const src = srcW / srcH;
    const dst = dstW / dstH;
    return [Math.min(1, src / dst), Math.min(1, dst / src)];
}

/**
 * Réglages du moteur film pour les paramètres de Motion (look, dosage, grain, weave, scintillement),
 * ou `null` si le film est éteint.
 */
export function motionFilmSettings(params = {}) {
    const look = params.filmLook;
    if (!look || look === 'none' || !getFilmLook(look) || !(Number(params.filmMix ?? 1) > 0)) return null;
    const base = filmSettingsForLook(look);
    return normalizeFilmSettings({
        ...base,
        amount: Number(params.filmMix ?? 1),
        grain: { ...base.grain, amount: base.grain.amount * Number(params.filmGrain ?? 1), animate: true },
        weave: base.weave + Number(params.filmWeave || 0),
        flicker: base.flicker + Number(params.filmFlicker || 0),
    });
}

export function createMotionRenderer(canvas, { preserveDrawingBuffer = false } = {}) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer });
    if (!gl) return null;

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(`Programme Motion : ${gl.getProgramInfoLog(prog)}`);
    }
    gl.useProgram(prog);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (name) => gl.getUniformLocation(prog, name);
    const uni = {
        tex: u('u_tex'), lut: u('u_lut'), hasLut: u('u_hasLut'), lutMix: u('u_lutMix'), res: u('u_res'),
        time: u('u_time'), bloom: u('u_bloom'), halation: u('u_halation'), grain: u('u_grain'), fit: u('u_fit'),
        glitch: u('u_glitch'), crt: u('u_crt'), crtDot: u('u_crtDot'), overlay: u('u_overlay'), hasOverlay: u('u_hasOverlay'),
        tunnel: u('u_tunnel'), tunnelSpeed: u('u_tunnelSpeed'),
    };

    const srcTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const lutTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lutTex);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    const overlayTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, overlayTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

    gl.uniform1i(uni.tex, 0);
    gl.uniform1i(uni.lut, 1);
    gl.uniform1i(uni.overlay, 2);

    let hasLut = false;
    let hasSource = false;
    let srcW = 0;
    let srcH = 0;
    let hasOverlay = false;
    const params = { lutMix: 1, bloom: 0, halation: 0, grain: 0, glitch: 0, crt: 0, crtDot: 6, tunnel: 0, tunnelSpeed: 1 };
    // Film Kaona : moteur créé à la demande dans ce contexte, réglages recalculés si les paramètres changent.
    let film = null;
    let filmKey = '';
    let filmSettings = null;
    let fps = 24;
    const filmFor = () => {
        const key = [params.filmLook, params.filmMix, params.filmGrain, params.filmWeave, params.filmFlicker].join('|');
        if (key !== filmKey) {
            filmKey = key;
            filmSettings = motionFilmSettings(params);
        }
        return filmSettings;
    };

    return {
        setLut(lut) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_3D, lutTex);
            if (!lut) {
                hasLut = false;
                return;
            }
            const n = lut.dimension;
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, cubeLutToRgba8(lut));
            hasLut = true;
        },
        setParams(next) {
            Object.assign(params, next);
        },
        /** Cadence de la timeline : le grain, le gate weave et le scintillement changent à chaque image. */
        setFps(next) {
            fps = Number(next) > 0 ? Number(next) : 24;
        },
        /** `source` : HTMLVideoElement, HTMLImageElement, ImageBitmap ou canvas. */
        uploadSource(source) {
            srcW = source.videoWidth || source.naturalWidth || source.width || 0;
            srcH = source.videoHeight || source.naturalHeight || source.height || 0;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, srcTex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
            // Mipmaps : le tunnel lit une version adoucie de l'image ; la réduction est aussi plus propre.
            gl.generateMipmap(gl.TEXTURE_2D);
            hasSource = true;
        },
        /** Calque transparent (canvas) superposé à l'image, ou `null` pour l'enlever. */
        setOverlay(layer) {
            if (!layer) { hasOverlay = false; return; }
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, overlayTex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
            hasOverlay = true;
        },
        render(timeSec = 0) {
            const w = canvas.width;
            const h = canvas.height;
            gl.viewport(0, 0, w, h);
            if (!hasSource) {
                gl.clearColor(0.05, 0.055, 0.07, 1);
                gl.clear(gl.COLOR_BUFFER_BIT);
                return;
            }
            gl.useProgram(prog);
            gl.bindVertexArray(vao);
            gl.uniform1f(uni.hasLut, hasLut ? 1 : 0);
            gl.uniform1f(uni.lutMix, params.lutMix);
            gl.uniform2f(uni.res, w, h);
            gl.uniform1f(uni.time, timeSec);
            gl.uniform1f(uni.bloom, params.bloom);
            gl.uniform1f(uni.halation, params.halation);
            gl.uniform1f(uni.grain, params.grain);
            gl.uniform1f(uni.glitch, params.glitch || 0);
            gl.uniform1f(uni.crt, params.crt || 0);
            gl.uniform1f(uni.crtDot, params.crtDot || 6);
            gl.uniform1f(uni.hasOverlay, hasOverlay ? 1 : 0);
            gl.uniform1f(uni.tunnel, params.tunnel || 0);
            gl.uniform1f(uni.tunnelSpeed, params.tunnelSpeed ?? 1);
            const [fx, fy] = computeFit(srcW, srcH, w, h);
            gl.uniform2f(uni.fit, fx, fy);
            const fs = filmFor();
            let filmInput = null;
            if (fs) {
                try {
                    if (!film) film = createFilmEngine(gl);
                    filmInput = film.inputTarget(w, h);
                } catch (err) {
                    console.warn('[Motion] film indisponible :', err);
                    filmInput = null;
                }
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, filmInput ? filmInput.framebuffer : null);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            if (filmInput) {
                film.render(fs, { target: null, targetWidth: w, targetHeight: h, frame: frameIndexAt(timeSec, fps), time: timeSec });
                gl.useProgram(prog);
                gl.bindVertexArray(vao);
            }
        },
        clearSource() {
            hasSource = false;
        },
        dispose() {
            if (film) { film.dispose(); film = null; }
            gl.deleteTexture(srcTex);
            gl.deleteTexture(lutTex);
            gl.deleteTexture(overlayTex);
            gl.deleteBuffer(buf);
            gl.deleteVertexArray(vao);
            gl.deleteProgram(prog);
        },
    };
}
