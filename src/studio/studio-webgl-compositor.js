// Compositeur Multi-Calques Matériel WebGL2 (v2.2.0) — Kaona Darkroom
// Accélère sur GPU la fusion multi-calques (les 27 modes de fusion en GLSL ES 3.00,
// FBO ping-pong RGBA8 / RGBA16F, cache de textures GPU indexé par `_pixelRev`, masques de fusion,
// Opacité + Fond %, transformation X/Y/Échelle/Rotation) avec repli CPU/Canvas2D transparent.

import { hasActiveLayerEffects } from './psd-codec.js';

export const BLEND_MODE_TO_GL_ID = Object.freeze({
    'source-over': 0,
    normal: 0,
    dissolve: 1,
    darken: 2,
    multiply: 3,
    'color-burn': 4,
    'linear-burn': 5,
    'darker-color': 6,
    lighten: 7,
    screen: 8,
    'color-dodge': 9,
    'linear-dodge': 10,
    'lighter-color': 11,
    overlay: 12,
    'soft-light': 13,
    'hard-light': 14,
    'vivid-light': 15,
    'linear-light': 16,
    'pin-light': 17,
    'hard-mix': 18,
    difference: 19,
    exclusion: 20,
    subtract: 21,
    divide: 22,
    hue: 23,
    saturation: 24,
    color: 25,
    luminosity: 26,
});

export const STUDIO_WEBGL2_VERTEX_SHADER = `#version 300 es
precision highp float;
out vec2 v_uv;
uniform int u_flipY;

void main() {
    vec2 pos = vec2(
        (gl_VertexID == 1) ? 3.0 : -1.0,
        (gl_VertexID == 2) ? 3.0 : -1.0
    );
    vec2 uv = 0.5 * (pos + 1.0);
    v_uv = (u_flipY == 1) ? vec2(uv.x, 1.0 - uv.y) : uv;
    gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const STUDIO_WEBGL2_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform int u_passType; // 0 = blend layer onto backdrop, 1 = final blit
uniform sampler2D u_backdropTex;
uniform sampler2D u_layerTex;
uniform sampler2D u_maskTex;
uniform int u_hasMask;
uniform int u_blendMode;
uniform float u_opacity;
uniform float u_fillOpacity;
uniform vec2 u_docSize;
uniform vec2 u_layerSize;
uniform vec2 u_layerPos;
uniform float u_layerScale;
uniform float u_layerRotRad;

float lum(vec3 c) {
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

vec3 clipColor(vec3 c) {
    float l = lum(c);
    float n = min(min(c.r, c.g), c.b);
    float x = max(max(c.r, c.g), c.b);
    if (n < 0.0) {
        c = l + (((c - l) * l) / max(l - n, 1e-5));
    }
    if (x > 1.0) {
        c = l + (((c - l) * (1.0 - l)) / max(x - l, 1e-5));
    }
    return clamp(c, 0.0, 1.0);
}

vec3 setLum(vec3 c, float l) {
    float d = l - lum(c);
    return clipColor(c + vec3(d));
}

float sat(vec3 c) {
    return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

vec3 setSat(vec3 c, float s) {
    float cMin = min(min(c.r, c.g), c.b);
    float cMax = max(max(c.r, c.g), c.b);
    if (cMax <= cMin + 1e-5) return vec3(0.0);
    return ((c - cMin) * s) / (cMax - cMin);
}

float softLightCh(float b, float s) {
    if (s <= 0.5) {
        return b - (1.0 - 2.0 * s) * b * (1.0 - b);
    }
    float d = (b <= 0.25) ? (((16.0 * b - 12.0) * b + 4.0) * b) : sqrt(b);
    return b + (2.0 * s - 1.0) * (d - b);
}

float colorDodgeCh(float b, float s) {
    if (b <= 0.0) return 0.0;
    if (s >= 1.0) return 1.0;
    return min(1.0, b / max(1.0 - s, 1e-5));
}

float colorBurnCh(float b, float s) {
    if (b >= 1.0) return 1.0;
    if (s <= 0.0) return 0.0;
    return 1.0 - min(1.0, (1.0 - b) / max(s, 1e-5));
}

float vividLightCh(float b, float s) {
    return (s <= 0.5) ? colorBurnCh(b, 2.0 * s) : colorDodgeCh(b, 2.0 * (s - 0.5));
}

float pinLightCh(float b, float s) {
    return (s <= 0.5) ? min(b, 2.0 * s) : max(b, 2.0 * (s - 0.5));
}

vec3 applyBlend27(vec3 b, vec3 s, int mode, vec2 fragCoord) {
    if (mode == 0) return s; // normal
    if (mode == 1) { // dissolve
        float n = fract(sin(dot(fragCoord, vec2(12.9898, 78.233))) * 43758.5453);
        return (n < 0.5) ? s : b;
    }
    if (mode == 2) return min(b, s); // darken
    if (mode == 3) return b * s; // multiply
    if (mode == 4) return vec3(colorBurnCh(b.r, s.r), colorBurnCh(b.g, s.g), colorBurnCh(b.b, s.b));
    if (mode == 5) return max(vec3(0.0), b + s - 1.0); // linear-burn
    if (mode == 6) return (lum(s) < lum(b)) ? s : b; // darker-color
    if (mode == 7) return max(b, s); // lighten
    if (mode == 8) return b + s - (b * s); // screen
    if (mode == 9) return vec3(colorDodgeCh(b.r, s.r), colorDodgeCh(b.g, s.g), colorDodgeCh(b.b, s.b));
    if (mode == 10) return min(vec3(1.0), b + s); // linear-dodge (add)
    if (mode == 11) return (lum(s) > lum(b)) ? s : b; // lighter-color
    if (mode == 12) { // overlay
        return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(vec3(0.5), b));
    }
    if (mode == 13) return vec3(softLightCh(b.r, s.r), softLightCh(b.g, s.g), softLightCh(b.b, s.b));
    if (mode == 14) { // hard-light
        return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(vec3(0.5), s));
    }
    if (mode == 15) return vec3(vividLightCh(b.r, s.r), vividLightCh(b.g, s.g), vividLightCh(b.b, s.b));
    if (mode == 16) return clamp(b + 2.0 * s - 1.0, 0.0, 1.0); // linear-light
    if (mode == 17) return vec3(pinLightCh(b.r, s.r), pinLightCh(b.g, s.g), pinLightCh(b.b, s.b));
    if (mode == 18) return step(vec3(1.0), b + s); // hard-mix
    if (mode == 19) return abs(b - s); // difference
    if (mode == 20) return b + s - 2.0 * b * s; // exclusion
    if (mode == 21) return max(vec3(0.0), b - s); // subtract
    if (mode == 22) return clamp(b / max(s, vec3(1e-4)), 0.0, 1.0); // divide
    if (mode == 23) return setLum(setSat(s, sat(b)), lum(b)); // hue
    if (mode == 24) return setLum(setSat(b, sat(s)), lum(b)); // saturation
    if (mode == 25) return setLum(s, lum(b)); // color
    if (mode == 26) return setLum(b, lum(s)); // luminosity
    return s;
}

void main() {
    if (u_passType == 1) {
        outColor = texture(u_backdropTex, v_uv);
        return;
    }

    vec4 dst = texture(u_backdropTex, v_uv);
    vec2 docPt = v_uv * u_docSize;
    vec2 scaledSize = u_layerSize * max(u_layerScale, 1e-4);
    vec2 center = u_layerPos + 0.5 * scaledSize;
    vec2 rel = docPt - center;

    if (abs(u_layerRotRad) > 1e-5) {
        float c = cos(-u_layerRotRad);
        float s = sin(-u_layerRotRad);
        rel = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
    }

    vec2 localPt = (rel / max(u_layerScale, 1e-4)) + 0.5 * u_layerSize;
    vec2 layerUv = localPt / max(u_layerSize, vec2(1.0));

    if (layerUv.x < 0.0 || layerUv.x > 1.0 || layerUv.y < 0.0 || layerUv.y > 1.0) {
        outColor = dst;
        return;
    }

    vec4 srcSample = texture(u_layerTex, layerUv);
    // Texture prémultipliée : on revient à la couleur droite pour les modes de fusion.
    if (srcSample.a > 1e-5) srcSample.rgb /= srcSample.a;
    float maskFactor = 1.0;
    if (u_hasMask == 1) {
        maskFactor = texture(u_maskTex, v_uv).r;
    }

    float srcA = clamp(srcSample.a * u_opacity * u_fillOpacity * maskFactor, 0.0, 1.0);
    if (srcA <= 1e-5) {
        outColor = dst;
        return;
    }

    float dstA = dst.a;
    vec3 blended = applyBlend27(dst.rgb, srcSample.rgb, u_blendMode, gl_FragCoord.xy);
    float outA = srcA + dstA * (1.0 - srcA);
    vec3 outRgb = (
        srcA * (1.0 - dstA) * srcSample.rgb +
        srcA * dstA * blended +
        (1.0 - srcA) * dstA * dst.rgb
    ) / max(outA, 1e-6);

    outColor = vec4(clamp(outRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
}
`;

export class StudioWebglCompositor {
    constructor() {
        this.canvas = null;
        this.gl = null;
        this.prog = null;
        this.vao = null;
        this.uniforms = {};
        this.fboWidth = 0;
        this.fboHeight = 0;
        this.fboIs16F = false;
        this.supportsFloatFbo = false;
        this.ping = null;
        this.pong = null;
        this.dummyTex = null;
        this.layerTexCache = new Map(); // key -> { tex, rev, width, height, lastUsed }
        this.failed = false;
    }

    init() {
        if (this.failed) return false;
        if (this.gl && !this.gl.isContextLost()) return true;
        if (typeof document === 'undefined') return false;

        try {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl2', {
                alpha: true,
                premultipliedAlpha: false,
                antialias: false,
                depth: false,
                stencil: false,
                preserveDrawingBuffer: true,
            });
            if (!gl) {
                this.failed = true;
                return false;
            }
            this.supportsFloatFbo = Boolean(gl.getExtension('EXT_color_buffer_float'));

            const vs = gl.createShader(gl.VERTEX_SHADER);
            gl.shaderSource(vs, STUDIO_WEBGL2_VERTEX_SHADER);
            gl.compileShader(vs);
            if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
                throw new Error(gl.getShaderInfoLog(vs) || 'VS compile error');
            }

            const fs = gl.createShader(gl.FRAGMENT_SHADER);
            gl.shaderSource(fs, STUDIO_WEBGL2_FRAGMENT_SHADER);
            gl.compileShader(fs);
            if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
                throw new Error(gl.getShaderInfoLog(fs) || 'FS compile error');
            }

            const prog = gl.createProgram();
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
                throw new Error(gl.getProgramInfoLog(prog) || 'Program link error');
            }
            gl.deleteShader(vs);
            gl.deleteShader(fs);

            const names = [
                'u_flipY', 'u_passType', 'u_backdropTex', 'u_layerTex', 'u_maskTex',
                'u_hasMask', 'u_blendMode', 'u_opacity', 'u_fillOpacity',
                'u_docSize', 'u_layerSize', 'u_layerPos', 'u_layerScale', 'u_layerRotRad',
            ];
            const uniforms = {};
            for (const n of names) uniforms[n] = gl.getUniformLocation(prog, n);

            const dummy = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, dummy);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

            this.canvas = c;
            this.gl = gl;
            this.prog = prog;
            this.vao = gl.createVertexArray();
            this.uniforms = uniforms;
            this.dummyTex = dummy;
            return true;
        } catch {
            this.failed = true;
            return false;
        }
    }

    _createFboPair(w, h, use16F) {
        const gl = this.gl;
        const makeOne = () => {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            if (use16F && this.supportsFloatFbo) {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
            } else {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            }
            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            return ok ? { fbo, tex } : null;
        };

        if (this.ping) {
            gl.deleteFramebuffer(this.ping.fbo);
            gl.deleteTexture(this.ping.tex);
        }
        if (this.pong) {
            gl.deleteFramebuffer(this.pong.fbo);
            gl.deleteTexture(this.pong.tex);
        }

        let a = makeOne();
        let b = a ? makeOne() : null;
        if ((!a || !b) && use16F) {
            if (a) { gl.deleteFramebuffer(a.fbo); gl.deleteTexture(a.tex); }
            if (b) { gl.deleteFramebuffer(b.fbo); gl.deleteTexture(b.tex); }
            a = makeOne(false);
            b = makeOne(false);
            use16F = false;
        }
        this.ping = a;
        this.pong = b;
        this.fboWidth = w;
        this.fboHeight = h;
        this.fboIs16F = Boolean(use16F);
        return Boolean(this.ping && this.pong);
    }

    _getOrUploadCanvasTex(cacheKey, sourceCanvas, rev, premultiply = false) {
        const gl = this.gl;
        const w = sourceCanvas.width;
        const h = sourceCanvas.height;
        const existing = this.layerTexCache.get(cacheKey);
        if (existing && existing.rev === rev && existing.width === w && existing.height === h && existing.premultiply === premultiply) {
            existing.lastUsed = performance.now();
            return existing.tex;
        }

        const tex = existing ? existing.tex : gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        // Calques : alpha prémultiplié, sinon le filtrage linéaire mélange les bords d'un PNG
        // détouré avec le noir des pixels transparents (liseré sombre).
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

        this.layerTexCache.set(cacheKey, {
            tex,
            rev,
            premultiply,
            width: w,
            height: h,
            lastUsed: performance.now(),
        });

        // Élagage LRU doux au-delà de 48 textures GPU en cache
        if (this.layerTexCache.size > 48) {
            let oldestKey = null;
            let oldestTime = Infinity;
            for (const [k, entry] of this.layerTexCache.entries()) {
                if (entry.lastUsed < oldestTime) {
                    oldestTime = entry.lastUsed;
                    oldestKey = k;
                }
            }
            if (oldestKey) {
                const victim = this.layerTexCache.get(oldestKey);
                if (victim?.tex) gl.deleteTexture(victim.tex);
                this.layerTexCache.delete(oldestKey);
            }
        }
        return tex;
    }

    compositeToCanvas(studio, targetCanvas) {
        if (!this.init()) return false;
        const gl = this.gl;
        const w = Math.max(1, Math.round(studio.width || 1440));
        const h = Math.max(1, Math.round(studio.height || 960));
        const want16F = (studio.bitDepth || 8) >= 16 && this.supportsFloatFbo;

        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        if (!this.ping || !this.pong || this.fboWidth !== w || this.fboHeight !== h || this.fboIs16F !== want16F) {
            if (!this._createFboPair(w, h, want16F)) return false;
        }

        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.ping.fbo);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(this.prog);
        gl.bindVertexArray(this.vao);
        gl.uniform1i(this.uniforms.u_backdropTex, 0);
        gl.uniform1i(this.uniforms.u_layerTex, 1);
        gl.uniform1i(this.uniforms.u_maskTex, 2);
        gl.uniform2f(this.uniforms.u_docSize, w, h);

        let srcFbo = this.ping;
        let dstFbo = this.pong;

        for (const layer of studio.layers || []) {
            if (!layer || layer.visible === false || !layer.canvas) continue;
            const op = Math.max(0, Math.min(1, Number(layer.opacity ?? 1)));
            const fillOp = Math.max(0, Math.min(1, Number(layer.fillOpacity ?? 1)));
            if (op * fillOp <= 0) continue;

            const rev = layer._pixelRev || 1;
            const lTex = this._getOrUploadCanvasTex(`${layer.id}:px`, layer.canvas, rev, true);
            const hasMask = Boolean(layer.maskCanvas);
            const mTex = hasMask
                ? this._getOrUploadCanvasTex(`${layer.id}:msk`, layer.maskCanvas, rev)
                : this.dummyTex;

            gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo.fbo);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, srcFbo.tex);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, lTex);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, mTex);

            gl.uniform1i(this.uniforms.u_flipY, 0);
            gl.uniform1i(this.uniforms.u_passType, 0);
            gl.uniform1i(this.uniforms.u_hasMask, hasMask ? 1 : 0);
            gl.uniform1i(this.uniforms.u_blendMode, BLEND_MODE_TO_GL_ID[layer.blendMode || 'source-over'] ?? 0);
            gl.uniform1f(this.uniforms.u_opacity, op);
            gl.uniform1f(this.uniforms.u_fillOpacity, fillOp);
            gl.uniform2f(this.uniforms.u_layerSize, layer.canvas.width, layer.canvas.height);
            gl.uniform2f(this.uniforms.u_layerPos, Number(layer.x || 0), Number(layer.y || 0));
            gl.uniform1f(this.uniforms.u_layerScale, Number(layer.scale || 1));
            gl.uniform1f(this.uniforms.u_layerRotRad, ((Number(layer.rotation) || 0) * Math.PI) / 180);

            gl.drawArrays(gl.TRIANGLES, 0, 3);

            const tmp = srcFbo;
            srcFbo = dstFbo;
            dstFbo = tmp;
        }

        // Passe finale vers le framebuffer par défaut avec inversion verticale Y pour Canvas2D
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcFbo.tex);
        gl.uniform1i(this.uniforms.u_flipY, 1);
        gl.uniform1i(this.uniforms.u_passType, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        targetCanvas.width = w;
        targetCanvas.height = h;
        const ctx2d = targetCanvas.getContext('2d');
        ctx2d.clearRect(0, 0, w, h);
        ctx2d.drawImage(this.canvas, 0, 0);
        return true;
    }
}

let _sharedCompositor = null;

export function getSharedStudioWebglCompositor() {
    if (!_sharedCompositor) {
        _sharedCompositor = new StudioWebglCompositor();
    }
    return _sharedCompositor;
}

export function canCompositeFastOnWebgl(studio) {
    if (typeof document === 'undefined' || !studio || studio.useWebglCompositor === false) {
        return false;
    }
    const maxTexDim = 8192;
    if ((studio.width || 0) > maxTexDim || (studio.height || 0) > maxTexDim) return false;
    if ((studio.bitDepth && studio.bitDepth !== 8) || (studio.colorMode && studio.colorMode !== 'rgb')) {
        return false;
    }
    const chVis = studio.channelVisibility;
    if (chVis && (chVis.r === false || chVis.g === false || chVis.b === false || chVis.a === false)) {
        return false;
    }
    if (Array.isArray(studio.spotChannels) && studio.spotChannels.some((s) => s && s.visible !== false)) {
        return false;
    }
    const layers = studio.layers || [];
    if (layers.length < 2) return false;
    // Transformation libre en cours : le rendu Canvas2D suit la boîte en direct.
    if (studio.freeTransform) return false;

    for (const l of layers) {
        if (!l || l.visible === false) continue;
        if (l.kind !== 'raster' || !l.canvas) return false;
        if (l.clippingMask || l.smartObject || l.dropShadow) return false;
        if (hasActiveLayerEffects(l.effects)) return false;
        if (l.displaceConfig?.enabled || l.liveShader?.enabled || l.cameraRawFilter) return false;
        const bif = l.blendIf;
        if (bif && ((bif.thisBlack || 0) > 0 || (bif.thisWhite ?? 255) < 255 || (bif.underBlack || 0) > 0 || (bif.underWhite ?? 255) < 255)) {
            return false;
        }
    }
    return true;
}

export function compositeStudioWithWebgl2(studio, targetCanvas) {
    const comp = getSharedStudioWebglCompositor();
    return comp.compositeToCanvas(studio, targetCanvas);
}
