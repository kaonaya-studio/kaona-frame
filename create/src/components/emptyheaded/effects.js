// The effects of the /visuals studio: what each one is called, its
// settings, and its fragment shader (GLSL ES 3.0, run by engine.js).
//
// Every movement is a function of the loop's phase, never of a time that
// grows: an effect's period is snapped to divide the loop's length (see
// effectivePeriod), so the last frame of the exported loop runs straight
// into the first. Trails, which look at the past, are the exception; the
// export renders a few seconds before frame 0 so they too start in their
// looping state.
//
// Each shader receives:
//   u_tex    the image so far (the layers, then the effects before this one)
//   u_prev   this effect's own previous output (feedback effects only)
//   u_blur   the image so far, blurred (effects with a `blur` stage only)
//   u_res    output size in pixels
//   u_phase  2π × (time / period), the effect's own cycle
//   u_frame  frame number, for grain
//   u_p0..u_p5   the numeric and choice settings below, in order
//   u_c0..u_c3   the colour settings, in order
// and defines vec4 effect(vec2 uv). The frame is aspect-corrected through
// P(uv) (centre at 0, height 1) and back through UV(p). Every effect also
// gets a Mix (engine.js): how much of it is laid over what came before.
//
// Alpha. An effect limited to some layers runs on each of them alone,
// before they are mixed (engine.js): there the alpha channel says how much
// of the frame the layer covers (a keyed clip, a reduced one). An effect
// that moves the image returns alpha with its samples, texture() carrying
// it along (the default; effects that combine several samples work theirs
// out); one that only recolours says `alpha: 'keep'`; one that adds light
// says `alpha: 'light'`, and its light shows past the layer's edges. On the
// whole picture alpha is 1 everywhere, and none of this changes a pixel.
//
// Sizes in pixels (blur radius, grain, mosaic) are given for a 1080-line
// frame and scaled with the output, so a 4K export looks like the preview.
//
// An effect that moves the image reads it with sharpTex() (engine.js)
// rather than texture(): a Catmull-Rom read, so that several of them in a
// row do not soften the picture a little more each time. The feedback
// effects (trails, fluid feedback) keep texture() for their past, which is
// resampled again every frame: a sharpening read there would build up.

export const CATEGORIES = [
    { id: 'distort', label: 'Déformation' },
    { id: 'blur', label: 'Flou' },
    { id: 'detail', label: 'Détail' },
    { id: 'light', label: 'Lumière' },
    { id: 'color', label: 'Couleur & LUT' },
    { id: 'particles', label: 'Particules & Fluides' },
    { id: 'texture', label: 'Texture' },
    { id: 'vintage', label: 'Vintage' },
    { id: 'time', label: 'Temps & Motion' },
];

// Effets Kaona multipasses (Film, Diffusion, Prisme, Objectif) : rendus par le moteur film de
// Frame (src/render/film), voir film-create.js et `def.custom` dans engine.js.
import { CREATE_FILM_EFFECTS } from '../../../../src/render/film/film-create.js';
import { legacyFingerprint } from '../../../../src/render/legacy-id.js';

const BLENDS = ['Normal', 'Écran', 'Incrustation', 'Produit', 'Lumière douce', 'Couleur'];

export const EFFECT_TYPES = [
    // ------------------------------------------------------------ distort
    {
        type: 'twirl',
        name: 'Twirl',
        category: 'distort',
        period: 8,
        params: [
            { key: 'amount', label: 'Angle', min: 0, max: 12, step: 0.05, value: 3 },
            { key: 'radius', label: 'Rayon', min: 0.1, max: 1.5, step: 0.01, value: 0.7 },
            { key: 'wobble', label: 'Balancier', min: 0, max: 1, step: 0.01, value: 1 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float r = length(p) / u_p1;
  float fall = 1.0 - smoothstep(0.0, 1.0, r);
  float a = u_p0 * mix(1.0, sin(u_phase), u_p2) * fall * fall;
  return sharpTex(u_tex, UV(rot(a) * p));
}`,
    },
    {
        type: 'twist',
        name: 'Twisted',
        category: 'distort',
        period: 12,
        params: [
            { key: 'twist', label: 'Torsion', min: 0, max: 20, step: 0.1, value: 4 },
            { key: 'spin', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 1 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float a = u_p0 * sin(u_phase) * length(p) + u_p1 * u_phase;
  return sharpTex(u_tex, UV(rot(a) * p));
}`,
    },
    {
        type: 'warp',
        name: 'Warp',
        category: 'distort',
        period: 16,
        params: [
            { key: 'amount', label: 'Intensité', min: 0, max: 0.6, step: 0.005, value: 0.12 },
            { key: 'scale', label: 'Échelle', min: 0.3, max: 8, step: 0.05, value: 1.8 },
            { key: 'reach', label: 'Course', min: 0.2, max: 4, step: 0.05, value: 1.5 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  vec2 q = p * u_p1;
  // Offsets on circles: back where they started at the end of each cycle.
  vec4 o1 = u_p2 * vec4(cos(u_phase), sin(u_phase), cos(u_phase + 1.3), sin(u_phase + 1.3));
  vec4 o2 = u_p2 * vec4(cos(-u_phase + 2.1), sin(-u_phase + 2.1), cos(u_phase + 4.2), sin(u_phase + 4.2));
  vec2 w = vec2(vnoise(q + o1.xy), vnoise(q + vec2(5.2, 1.3) + o1.zw));
  vec2 d = vec2(vnoise(q + 2.5 * w + vec2(1.7, 9.2) + o2.xy), vnoise(q + 2.5 * w + vec2(8.3, 2.8) + o2.zw)) - 0.5;
  return sharpTex(u_tex, UV(p + d * u_p0));
}`,
    },
    {
        type: 'drift',
        name: 'Drift',
        category: 'distort',
        period: 24,
        params: [
            { key: 'zoom', label: 'Zoom', min: 0, max: 0.6, step: 0.005, value: 0.12 },
            { key: 'pan', label: 'Déplacement', min: 0, max: 0.4, step: 0.005, value: 0.06 },
            { key: 'turn', label: 'Rotation (°)', min: 0, max: 45, step: 0.5, value: 3 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float z = 1.0 + u_p0 * (0.5 - 0.5 * cos(u_phase));
  vec2 pan = u_p1 * vec2(sin(u_phase), 0.6 * sin(2.0 * u_phase));
  p = rot(radians(u_p2) * sin(u_phase)) * (p / z) + pan;
  return sharpTex(u_tex, UV(p));
}`,
    },
    {
        type: 'ripples',
        name: 'Ripples',
        category: 'distort',
        period: 6,
        params: [
            { key: 'amp', label: 'Amplitude', min: 0, max: 0.08, step: 0.001, value: 0.012 },
            { key: 'freq', label: 'Fréquence', min: 1, max: 80, step: 0.5, value: 18 },
            { key: 'waves', label: 'Vagues par cycle', min: 1, max: 12, step: 1, value: 1 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float r = length(p);
  vec2 dir = r > 1e-5 ? p / r : vec2(0.0);
  p += dir * u_p0 * sin(6.2831853 * u_p1 * r - u_p2 * u_phase);
  return sharpTex(u_tex, UV(p));
}`,
    },
    {
        type: 'suck',
        name: 'Suckr',
        category: 'distort',
        period: 10,
        params: [
            { key: 'amount', label: 'Aspiration', min: 0, max: 1.5, step: 0.01, value: 0.5 },
            { key: 'radius', label: 'Rayon', min: 0.1, max: 1.5, step: 0.01, value: 0.8 },
            { key: 'swirl', label: 'Tourbillon', min: -6, max: 6, step: 0.05, value: 1.2 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float r = length(p);
  float s = u_p0 * (0.5 - 0.5 * cos(u_phase));
  float inside = 1.0 - smoothstep(0.0, u_p1, r);
  // Points near the centre read from further out: the image pours in.
  float k = min(pow(max(r / u_p1, 1e-3), -s * inside), 8.0);
  return sharpTex(u_tex, UV(rot(u_p2 * s * inside) * (p * k)));
}`,
    },
    {
        type: 'zoom',
        name: 'Infinite zoom',
        category: 'distort',
        period: 6,
        params: [
            { key: 'nest', label: 'Emboîtement', min: 1.2, max: 5, step: 0.05, value: 2 },
            { key: 'cycles', label: 'Niveaux par cycle (− = recul)', min: -4, max: 4, step: 1, value: 1 },
            { key: 'spin', label: 'Rotation par niveau (°)', min: -90, max: 90, step: 1, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float a = aspect();
  // Box norm: 1 on the frame's edge.
  float m = max(abs(p.x) / (0.5 * a), abs(p.y) / 0.5);
  float lk = log(u_p0);
  float z = fract(-u_p1 * u_phase / 6.2831853);
  float level = ceil(log(max(m, 1e-5)) / lk + z);
  vec2 q = rot(radians(u_p2) * (level - z)) * (p * exp((z - level) * lk));
  return sharpTex(u_tex, UV(q));
}`,
    },
    {
        type: 'kaleido',
        name: 'Kaléidoscope',
        category: 'distort',
        period: 20,
        params: [
            { key: 'segments', label: 'Segments', min: 2, max: 16, step: 1, value: 6 },
            { key: 'spin', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 1 },
            { key: 'zoom', label: 'Zoom', min: 0.3, max: 3, step: 0.01, value: 1 },
            { key: 'offset', label: 'Décalage', min: 0, max: 0.6, step: 0.005, value: 0.12 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float r = length(p);
  float seg = 6.2831853 / u_p0;
  float a = mod(atan(p.y, p.x), seg);
  a = abs(a - 0.5 * seg);
  vec2 q = r * vec2(cos(a), sin(a));
  q = rot(u_p1 * u_phase) * (q / u_p2) + vec2(u_p3, 0.0);
  return sharpTex(u_tex, UV(q));
}`,
    },
    {
        type: 'mirror',
        name: 'Miroir',
        category: 'distort',
        period: 10,
        params: [
            { key: 'mode', label: 'Symétrie', options: ['Gauche → droite', 'Droite → gauche', 'Haut → bas', 'Bas → haut', 'Quatre quarts'], value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 q = uv;
  int m = int(u_p0 + 0.5);
  if (m == 0 || m == 4) q.x = q.x > 0.5 ? 1.0 - q.x : q.x;
  if (m == 1) q.x = q.x < 0.5 ? 1.0 - q.x : q.x;
  if (m == 2 || m == 4) q.y = q.y < 0.5 ? 1.0 - q.y : q.y;
  if (m == 3) q.y = q.y > 0.5 ? 1.0 - q.y : q.y;
  return texture(u_tex, q);
}`,
    },
    {
        type: 'lens',
        name: 'Objectif (fisheye)',
        category: 'distort',
        period: 8,
        params: [
            { key: 'amount', label: 'Courbure (− = coussinet)', min: -1, max: 1.5, step: 0.01, value: 0.35 },
            { key: 'pulse', label: 'Respiration', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float k = u_p0 * mix(1.0, 0.5 - 0.5 * cos(u_phase), u_p1);
  float r2 = dot(p, p);
  // Scaled back so the frame's middle edges stay where they were.
  p *= (1.0 + k * r2) / (1.0 + k * 0.25);
  return sharpTex(u_tex, UV(p));
}`,
    },
    // --------------------------------------------------------------- blur
    {
        type: 'blur',
        name: 'Flou',
        category: 'blur',
        period: 8,
        params: [
            { key: 'radius', label: 'Rayon (px)', min: 0, max: 160, step: 0.5, value: 14 },
            { key: 'breathe', label: 'Respiration', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        blur: {
            radius: (p, phase) => p.radius * (1 - p.breathe * (0.5 - 0.5 * Math.cos(phase))),
            max: (p) => p.radius,
        },
        glsl: `
vec4 effect(vec2 uv) { return texture(u_blur, uv); }`,
    },
    {
        type: 'radialblur',
        name: 'Flou radial',
        category: 'blur',
        period: 6,
        params: [
            { key: 'zoom', label: 'Zoom', min: 0, max: 0.5, step: 0.002, value: 0.08 },
            { key: 'spin', label: 'Rotation (°)', min: 0, max: 30, step: 0.1, value: 0 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0.5 },
            { key: 'cx', label: 'Centre X', min: -0.5, max: 0.5, step: 0.005, value: 0 },
            { key: 'cy', label: 'Centre Y', min: -0.5, max: 0.5, step: 0.005, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 c = vec2(u_p3 * aspect(), u_p4);
  vec2 p = P(uv) - c;
  float k = mix(1.0, 0.5 - 0.5 * cos(u_phase), u_p2);
  float z = u_p0 * k;
  float a = radians(u_p1) * k;
  vec4 acc = vec4(0.0);
  float j = ihash(gl_FragCoord.xy, u_frame);
  for (int i = 0; i < 48; i++) {
    float f = (float(i) + j) / 48.0;
    acc += texture(u_tex, UV(rot(a * f) * (p * (1.0 - z * f)) + c));
  }
  return acc / 48.0;
}`,
    },
    // -------------------------------------------------------------- light
    {
        type: 'bloom',
        name: 'Bloom (lueur)',
        category: 'light',
        alpha: 'light',
        period: 8,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.6 },
            { key: 'knee', label: 'Douceur du seuil', min: 0, max: 0.5, step: 0.01, value: 0.2 },
            { key: 'radius', label: 'Rayon (px)', min: 2, max: 300, step: 1, value: 60 },
            { key: 'intensity', label: 'Intensité', min: 0, max: 4, step: 0.01, value: 1 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
            { key: 'tint', label: 'Teinte', color: true, value: '#ffffff' },
        ],
        blur: {
            radius: (p) => p.radius,
            max: (p) => p.radius,
            prefilter: (p) => ({ threshold: p.threshold, knee: p.knee }),
        },
        glsl: `
vec4 effect(vec2 uv) {
  vec3 base = texture(u_tex, uv).rgb;
  float k = 1.0 - u_p4 * (0.5 - 0.5 * cos(u_phase));
  vec3 glow = texture(u_blur, uv).rgb * u_c0 * u_p3 * k;
  return vec4(1.0 - (1.0 - base) * (1.0 - clamp(glow, 0.0, 1.0)) + max(glow - 1.0, 0.0) * 0.25, 1.0);
}`,
    },
    {
        type: 'halation',
        name: 'Halation',
        category: 'light',
        alpha: 'light',
        period: 8,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.55 },
            { key: 'knee', label: 'Douceur du seuil', min: 0, max: 0.5, step: 0.01, value: 0.25 },
            { key: 'radius', label: 'Rayon (px)', min: 2, max: 200, step: 1, value: 40 },
            { key: 'intensity', label: 'Intensité', min: 0, max: 5, step: 0.01, value: 1.8 },
            { key: 'core', label: 'Épargner les hautes lumières', min: 0, max: 1, step: 0.01, value: 0.6 },
            { key: 'color', label: 'Couleur', color: true, value: '#ff3b1d' },
        ],
        blur: {
            radius: (p) => p.radius,
            max: (p) => p.radius,
            prefilter: (p) => ({ threshold: p.threshold, knee: p.knee }),
        },
        // The film's red fringe: the light that scattered back through the
        // emulsion, around the highlights rather than on them.
        glsl: `
vec4 effect(vec2 uv) {
  vec3 base = texture(u_tex, uv).rgb;
  float h = luma(texture(u_blur, uv).rgb);
  float spare = 1.0 - u_p4 * smoothstep(0.55, 1.0, luma(base));
  vec3 glow = u_c0 * h * u_p3 * spare;
  return vec4(base + glow * (1.0 - base * 0.5), 1.0);
}`,
    },
    {
        type: 'orbit',
        name: 'Orbit',
        category: 'light',
        alpha: 'light',
        period: 14,
        params: [
            { key: 'intensity', label: 'Intensité', min: 0, max: 1.5, step: 0.01, value: 0.4 },
            { key: 'size', label: 'Taille', min: 0.05, max: 1.2, step: 0.01, value: 0.45 },
            { key: 'reach', label: 'Orbite', min: 0, max: 0.8, step: 0.01, value: 0.3 },
            { key: 'c0', label: 'Lueur 1', color: true, value: '#8b5cf6' },
            { key: 'c1', label: 'Lueur 2', color: true, value: '#ec4899' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  vec3 base = texture(u_tex, uv).rgb;
  float a = aspect();
  vec2 g1 = u_p2 * vec2(a * cos(u_phase), 0.75 * sin(u_phase));
  vec2 g2 = u_p2 * vec2(-a * 0.9 * cos(u_phase + 2.2), -0.8 * sin(u_phase + 2.2));
  float s2 = u_p1 * u_p1;
  vec3 glow = u_c0 * exp(-dot(p - g1, p - g1) / s2) + u_c1 * exp(-dot(p - g2, p - g2) / s2);
  return vec4(screen(base, clamp(glow * u_p0, 0.0, 1.0)), 1.0);
}`,
    },
    {
        type: 'lightleak',
        name: 'Fuite de lumière',
        category: 'light',
        alpha: 'light',
        period: 18,
        params: [
            { key: 'intensity', label: 'Intensité', min: 0, max: 1.5, step: 0.01, value: 0.55 },
            { key: 'size', label: 'Taille', min: 0.2, max: 2, step: 0.01, value: 0.9 },
            { key: 'c0', label: 'Couleur 1', color: true, value: '#ff7a2f' },
            { key: 'c1', label: 'Couleur 2', color: true, value: '#ff2d75' },
        ],
        // Two broad glows sweeping in from the frame's edges, as light
        // fogging the film at the end of a roll.
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  vec3 base = texture(u_tex, uv).rgb;
  float a = aspect();
  vec2 c1 = vec2(-0.75 * a + 0.25 * a * sin(u_phase), 0.35 * cos(u_phase));
  vec2 c2 = vec2(0.7 * a * cos(u_phase + 1.9), -0.62 + 0.18 * sin(2.0 * u_phase));
  float s = u_p1 * u_p1;
  float f1 = exp(-dot(p - c1, (p - c1) * vec2(0.55, 1.6)) / s);
  float f2 = exp(-dot(p - c2, (p - c2) * vec2(1.4, 0.6)) / s);
  float flicker = 0.85 + 0.15 * sin(3.0 * u_phase) * sin(5.0 * u_phase);
  vec3 leak = (u_c0 * f1 + u_c1 * f2) * u_p0 * flicker;
  return vec4(screen(base, clamp(leak, 0.0, 1.0)), 1.0);
}`,
    },
    {
        type: 'vignette',
        name: 'Vignette',
        category: 'light',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'amount', label: 'Intensité', min: 0, max: 1.5, step: 0.01, value: 0.6 },
            { key: 'softness', label: 'Douceur', min: 0.05, max: 1.2, step: 0.01, value: 0.5 },
            { key: 'round', label: 'Rondeur', min: 0, max: 1, step: 0.01, value: 0.6 },
            { key: 'color', label: 'Couleur', color: true, value: '#000000' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec3 base = texture(u_tex, uv).rgb;
  vec2 q = uv - 0.5;
  q.x *= mix(1.0, aspect(), u_p2);
  float d = length(q) * 2.0 / mix(1.0, length(vec2(aspect(), 1.0)) / 1.41421, u_p2);
  float v = smoothstep(1.0 - u_p1, 1.0 + u_p1 * 0.5, d) * u_p0;
  return vec4(mix(base, u_c0, clamp(v, 0.0, 1.0)), 1.0);
}`,
    },
    // -------------------------------------------------------------- color
    {
        type: 'color',
        name: 'Couleur',
        category: 'color',
        alpha: 'keep',
        period: 20,
        params: [
            { key: 'exposure', label: 'Exposition (IL)', min: -3, max: 3, step: 0.01, value: 0 },
            { key: 'contrast', label: 'Contraste', min: 0, max: 2.5, step: 0.01, value: 1 },
            { key: 'saturation', label: 'Saturation', min: 0, max: 2.5, step: 0.01, value: 1 },
            { key: 'hue', label: 'Teinte (°)', min: -180, max: 180, step: 1, value: 0 },
            { key: 'cycle', label: 'Tours de teinte par cycle', min: -3, max: 3, step: 1, value: 0 },
            { key: 'temperature', label: 'Température', min: -1, max: 1, step: 0.01, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec3 c = texture(u_tex, uv).rgb * exp2(u_p0);
  c = (c - 0.5) * u_p1 + 0.5;
  float l = luma(c);
  c = mix(vec3(l), c, u_p2);
  c = hueRotate(c, radians(u_p3) + u_p4 * u_phase);
  c *= vec3(1.0 + 0.12 * u_p5, 1.0, 1.0 - 0.12 * u_p5);
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
    },
    {
        type: 'duotone',
        name: 'Duotone',
        category: 'color',
        alpha: 'keep',
        period: 12,
        params: [
            { key: 'contrast', label: 'Contraste', min: 0.3, max: 3, step: 0.01, value: 1.2 },
            { key: 'balance', label: 'Équilibre', min: -0.5, max: 0.5, step: 0.005, value: 0 },
            { key: 'shadows', label: 'Ombres', color: true, value: '#1b0f3a' },
            { key: 'highlights', label: 'Lumières', color: true, value: '#ffb3d9' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  float l = luma(texture(u_tex, uv).rgb);
  l = clamp((l - 0.5 + u_p1) * u_p0 + 0.5, 0.0, 1.0);
  return vec4(mix(u_c0, u_c1, smoothstep(0.0, 1.0, l)), 1.0);
}`,
    },
    {
        type: 'gradientmap',
        name: 'Gradient map',
        category: 'color',
        alpha: 'keep',
        period: 12,
        params: [
            { key: 'mid', label: 'Point milieu', min: 0.05, max: 0.95, step: 0.01, value: 0.5 },
            { key: 'contrast', label: 'Contraste', min: 0.3, max: 3, step: 0.01, value: 1 },
            { key: 'cycle', label: 'Défilement par cycle', min: -4, max: 4, step: 1, value: 0 },
            { key: 'c0', label: 'Ombres', color: true, value: '#0b0322' },
            { key: 'c1', label: 'Tons moyens', color: true, value: '#c026d3' },
            { key: 'c2', label: 'Lumières', color: true, value: '#fde68a' },
        ],
        // Brightness picks a colour along a three-stop ramp. With Défilement,
        // the ramp slides through the image and comes back around (the ramp
        // is mirrored so its two ends meet without a seam).
        glsl: `
vec3 ramp(float x) {
  return x < u_p0 ? mix(u_c0, u_c1, x / u_p0) : mix(u_c1, u_c2, (x - u_p0) / (1.0 - u_p0));
}
vec4 effect(vec2 uv) {
  float l = luma(texture(u_tex, uv).rgb);
  l = clamp((l - 0.5) * u_p1 + 0.5, 0.0, 1.0);
  if (abs(u_p2) > 0.5) {
    float x = fract(l * 0.5 + u_p2 * u_phase / 6.2831853);
    l = 1.0 - abs(1.0 - 2.0 * x);
  }
  return vec4(ramp(l), 1.0);
}`,
    },
    {
        type: 'gradient',
        name: 'Dégradé superposé',
        category: 'color',
        alpha: 'keep',
        period: 16,
        params: [
            { key: 'shape', label: 'Forme', options: ['Linéaire', 'Radial'], value: 0 },
            { key: 'blend', label: 'Fusion', options: BLENDS, value: 1 },
            { key: 'angle', label: 'Angle (°)', min: 0, max: 360, step: 1, value: 45 },
            { key: 'spin', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 0 },
            { key: 'sweep', label: 'Balayage', min: 0, max: 1, step: 0.01, value: 0.3 },
            { key: 'spread', label: 'Étendue', min: 0.2, max: 3, step: 0.01, value: 1 },
            { key: 'c0', label: 'Couleur 1', color: true, value: '#7c3aed' },
            { key: 'c1', label: 'Couleur 2', color: true, value: '#f97316' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec3 base = texture(u_tex, uv).rgb;
  vec2 p = P(uv);
  float x;
  if (u_p0 < 0.5) {
    float a = radians(u_p2) + u_p3 * u_phase;
    x = dot(p, vec2(cos(a), sin(a))) / u_p5 + 0.5 + 0.35 * u_p4 * sin(u_phase);
  } else {
    x = length(p - 0.25 * u_p4 * vec2(cos(u_phase), sin(u_phase))) / (0.7 * u_p5);
  }
  vec3 g = mix(u_c0, u_c1, smoothstep(0.0, 1.0, clamp(x, 0.0, 1.0)));
  return vec4(blendColor(base, g, int(u_p1 + 0.5)), 1.0);
}`,
    },
    {
        type: 'chroma',
        name: 'Aberration chromatique',
        category: 'color',
        period: 6,
        params: [
            { key: 'amount', label: 'Écart', min: 0, max: 0.04, step: 0.0005, value: 0.006 },
            { key: 'mode', label: 'Direction', options: ['Depuis le centre', 'Selon un angle'], value: 0 },
            { key: 'angle', label: 'Angle (°)', min: 0, max: 360, step: 1, value: 0 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float k = u_p0 * mix(1.0, 0.5 - 0.5 * cos(u_phase), u_p3);
  vec2 d = u_p1 < 0.5 ? p * k * 2.0 : vec2(cos(radians(u_p2)), sin(radians(u_p2))) * k;
  vec4 r = sharpTex(u_tex, UV(p + d));
  vec4 g = sharpTex(u_tex, uv);
  vec4 b = sharpTex(u_tex, UV(p - d));
  return vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`,
    },
    {
        type: 'posterize',
        name: 'Postérisation',
        category: 'color',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'levels', label: 'Niveaux', min: 2, max: 16, step: 1, value: 5 },
            { key: 'gamma', label: 'Gamma', min: 0.4, max: 2.5, step: 0.01, value: 1 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec3 c = pow(texture(u_tex, uv).rgb, vec3(u_p1));
  c = floor(c * u_p0 + 0.5) / u_p0;
  return vec4(pow(c, vec3(1.0 / u_p1)), 1.0);
}`,
    },
    // ------------------------------------------------------------ texture
    {
        type: 'grain',
        name: 'Grain',
        category: 'texture',
        alpha: 'keep',
        period: 10,
        timeless: true,
        params: [
            { key: 'amount', label: 'Quantité', min: 0, max: 0.5, step: 0.005, value: 0.1 },
            { key: 'size', label: 'Taille', min: 0.5, max: 5, step: 0.05, value: 1.2 },
            { key: 'color', label: 'Couleur', min: 0, max: 1, step: 0.01, value: 0.15 },
            { key: 'rate', label: 'Cadence (images/s)', min: 1, max: 60, step: 1, value: 24 },
        ],
        // A new grain pattern `rate` times a second of loop time, whatever
        // the screen's refresh rate or the export's frame rate: it used to
        // change on every frame drawn, so the preview's uneven frames made it
        // stutter. Integer hash (no fract-of-sine streaks), three draws
        // averaged for a softer, film-like distribution, strongest in the
        // mid-tones as on film.
        glsl: `
vec4 effect(vec2 uv) {
  vec4 cur = texture(u_tex, uv);
  float n = max(1.0, floor(u_loop * u_p3 + 0.5));
  float f = mod(floor(u_time / u_loop * n), n);
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, u_p1 * u_res.y / 1080.0));
  float g = (ihash(cell, f * 8.0) + ihash(cell, f * 8.0 + 1.0) + ihash(cell, f * 8.0 + 2.0)) / 3.0 - 0.5;
  vec3 col = vec3(ihash(cell, f * 8.0 + 3.0), ihash(cell, f * 8.0 + 4.0), ihash(cell, f * 8.0 + 5.0)) - 0.5;
  vec3 noise = mix(vec3(g) * 1.7, col, u_p2);
  float l = luma(cur.rgb);
  float response = 1.0 - pow(abs(l - 0.5) * 2.0, 2.0) * 0.6;
  return vec4(clamp(cur.rgb + noise * u_p0 * response, 0.0, 1.0), 1.0);
}`,
    },
    {
        type: 'scanlines',
        name: 'VHS',
        category: 'vintage',
        alpha: 'keep',
        period: 6,
        params: [
            { key: 'tracking', label: 'Défaut de tracking', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'bleed', label: 'Bavure des couleurs', min: 0, max: 0.02, step: 0.0002, value: 0.006 },
            { key: 'noise', label: 'Neige', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'saturation', label: 'Saturation', min: 0, max: 1.5, step: 0.01, value: 0.85 },
            { key: 'lines', label: 'Lignes', min: 0, max: 1, step: 0.01, value: 0.25 },
            { key: 'wobble', label: 'Tremblement', min: 0, max: 0.01, step: 0.0001, value: 0.0015 },
        ],
        // A tape played back: luminance sharp, colour smeared sideways (it
        // is recorded at a fraction of the resolution), a tracking band
        // drifting down, the head-switching tear in the bottom lines, snow.
        // Line jitter and snow change 30 times a second, as the tape's
        // frames.
        glsl: `
vec3 rgb2yiq(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312))); }
vec3 yiq2rgb(vec3 y) { return vec3(y.x + 0.956 * y.y + 0.621 * y.z, y.x - 0.272 * y.y - 0.647 * y.z, y.x - 1.106 * y.y + 1.703 * y.z); }
vec4 effect(vec2 uv) {
  float n = max(1.0, floor(u_loop * 30.0 + 0.5));
  float f = mod(floor(u_time / u_loop * n), n);
  float bandY = fract(-u_phase / 6.2831853);
  float band = exp(-pow((uv.y - bandY) * 14.0, 2.0)) * u_p0;
  float row = floor(uv.y * 486.0);
  float jitter = (ihash(vec2(row, f), 3.0) - 0.5) * u_p5 + band * (ihash(vec2(row, f), 4.0) - 0.3) * 0.08;
  float bottom = smoothstep(0.035, 0.0, uv.y);
  jitter += bottom * 0.03 * (ihash(vec2(row, f), 5.0) - 0.2);
  vec2 q = vec2(uv.x + jitter, uv.y);
  float y = rgb2yiq(texture(u_tex, q).rgb).x;
  vec2 iq = vec2(0.0);
  for (int i = -2; i <= 2; i++) iq += rgb2yiq(texture(u_tex, q + vec2((float(i) + 0.5) * u_p1, 0.0)).rgb).yz;
  vec3 c = yiq2rgb(vec3(y, iq / 5.0 * u_p3));
  float sl = 0.5 + 0.5 * cos(uv.y * 486.0 * 3.14159265);
  c *= 1.0 - u_p4 * (1.0 - sl) * 0.6;
  float snow = ihash(floor(gl_FragCoord.xy / max(1.0, u_res.y / 540.0)), f + 17.0);
  c += (snow - 0.5) * u_p2 * (0.12 + band * 1.5 + bottom * 0.8);
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
    },
    {
        type: 'glitch',
        name: 'Glitch',
        category: 'texture',
        period: 4,
        params: [
            { key: 'intensity', label: 'Intensité', min: 0, max: 1, step: 0.01, value: 0.45 },
            { key: 'blocks', label: 'Bandes', min: 2, max: 60, step: 1, value: 14 },
            { key: 'steps', label: 'Changements par cycle', min: 1, max: 120, step: 1, value: 24 },
            { key: 'split', label: 'Séparation RVB', min: 0, max: 0.06, step: 0.0005, value: 0.012 },
        ],
        // Random, but drawn from the cycle's step number: the same frames
        // glitch the same way on every pass of the loop.
        glsl: `
vec4 effect(vec2 uv) {
  float step_ = floor(fract(u_phase / 6.2831853) * u_p2);
  float band = floor(uv.y * u_p1);
  float on = step(1.0 - u_p0 * 0.6, hash(vec2(step_, 7.0)));
  float hit = step(1.0 - u_p0, hash(vec2(band, step_))) * on;
  float shift = (hash(vec2(band + 3.0, step_)) - 0.5) * 0.25 * hit;
  vec2 q = vec2(fract(uv.x + shift), uv.y);
  float s = u_p3 * (0.3 + hit);
  vec4 r = sharpTex(u_tex, q + vec2(s, 0.0));
  vec4 g = sharpTex(u_tex, q);
  vec4 b = sharpTex(u_tex, q - vec2(s, 0.0));
  return vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`,
    },
    {
        type: 'pixelate',
        name: 'Mosaïque',
        category: 'texture',
        period: 8,
        params: [
            { key: 'size', label: 'Taille (px)', min: 2, max: 160, step: 1, value: 18 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  float s = max(1.0, u_p0 * u_res.y / 1080.0 * mix(1.0, 0.5 - 0.5 * cos(u_phase), u_p1));
  vec2 cell = (floor(gl_FragCoord.xy / s) + 0.5) * s / u_res;
  return texture(u_tex, cell);
}`,
    },
    {
        type: 'edges',
        name: 'Contours néon',
        category: 'texture',
        alpha: 'keep',
        period: 8,
        params: [
            { key: 'strength', label: 'Force', min: 0, max: 8, step: 0.05, value: 2 },
            { key: 'keep', label: 'Image d’origine', min: 0, max: 1, step: 0.01, value: 0.25 },
            { key: 'color', label: 'Couleur', color: true, value: '#bdabe8' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 px = 1.5 / u_res * (u_res.y / 1080.0);
  float tl = luma(texture(u_tex, uv + px * vec2(-1.0, 1.0)).rgb), t = luma(texture(u_tex, uv + px * vec2(0.0, 1.0)).rgb), tr = luma(texture(u_tex, uv + px * vec2(1.0, 1.0)).rgb);
  float l = luma(texture(u_tex, uv + px * vec2(-1.0, 0.0)).rgb), r = luma(texture(u_tex, uv + px * vec2(1.0, 0.0)).rgb);
  float bl = luma(texture(u_tex, uv + px * vec2(-1.0, -1.0)).rgb), b = luma(texture(u_tex, uv + px * vec2(0.0, -1.0)).rgb), br = luma(texture(u_tex, uv + px * vec2(1.0, -1.0)).rgb);
  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  float gy = -bl - 2.0 * b - br + tl + 2.0 * t + tr;
  float e = clamp(length(vec2(gx, gy)) * u_p0, 0.0, 1.0);
  vec3 base = texture(u_tex, uv).rgb * u_p1;
  return vec4(screen(base, u_c0 * e), 1.0);
}`,
    },
    // --------------------------------------------------------------- time
    {
        type: 'trails',
        name: 'Trails',
        category: 'time',
        period: 10,
        feedback: true,
        timeless: true,
        // What one picture does to the next, as set for 60 i/s; scaled to
        // the time a picture stands for (paramsForStep), so the trails are
        // the same at any frame rate, in the preview as in the export.
        perFrame: { amount: 'decay', zoom: 'rate', turn: 'rate' },
        params: [
            { key: 'amount', label: 'Persistance', min: 0, max: 0.985, step: 0.005, value: 0.85 },
            { key: 'mode', label: 'Mode', options: ['Fondu', 'Lumière'], value: 0 },
            { key: 'zoom', label: 'Zoom du retour', min: -0.04, max: 0.04, step: 0.001, value: 0.006 },
            { key: 'turn', label: 'Rotation du retour (°)', min: -3, max: 3, step: 0.05, value: 0.4 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec4 cur = texture(u_tex, uv);
  // The past drawn again, slightly zoomed and turned: the echoes spiral.
  vec2 p = rot(radians(u_p3)) * (P(uv) / (1.0 + u_p2));
  vec4 past = texture(u_prev, UV(p));
  return u_p1 < 0.5 ? mix(cur, past, u_p0) : max(cur, past * u_p0);
}`,
    },
    // --------------------------------------------- abstract visualizers
    {
        type: 'deepglow',
        name: 'Lueur profonde',
        category: 'light',
        alpha: 'light',
        period: 8,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.45 },
            { key: 'knee', label: 'Douceur du seuil', min: 0, max: 0.5, step: 0.01, value: 0.3 },
            { key: 'spread', label: 'Étendue', min: 0, max: 1, step: 0.01, value: 0.75 },
            { key: 'intensity', label: 'Intensité', min: 0, max: 6, step: 0.01, value: 1.6 },
            { key: 'saturation', label: 'Saturation de la lueur', min: 0, max: 2, step: 0.01, value: 1.2 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
            { key: 'tint', label: 'Teinte', color: true, value: '#ffffff' },
        ],
        // A glow made of the bright parts at seven sizes, from a few pixels
        // to most of the frame, added up (engine.js, glowChain): close to
        // the light's own falloff, wide and soft without going flat.
        glow: {
            prefilter: (p) => ({ threshold: p.threshold, knee: p.knee }),
            spread: (p) => p.spread,
        },
        glsl: `
vec4 effect(vec2 uv) {
  vec3 base = texture(u_tex, uv).rgb;
  vec3 g = texture(u_blur, uv).rgb;
  g = mix(vec3(luma(g)), g, u_p4) * u_c0;
  float k = u_p3 * (1.0 - u_p5 * (0.5 - 0.5 * cos(u_phase)));
  return vec4(1.0 - (1.0 - base) * exp(-g * k), 1.0);
}`,
    },
    {
        type: 'flow',
        name: 'Feedback fluide',
        category: 'time',
        period: 12,
        feedback: true,
        perFrame: { amount: 'decay', flow: 'rate', hue: 'rate', zoom: 'rate' },
        params: [
            { key: 'amount', label: 'Persistance', min: 0, max: 0.99, step: 0.005, value: 0.9 },
            { key: 'flow', label: 'Courant', min: 0, max: 10, step: 0.05, value: 2.5 },
            { key: 'scale', label: 'Échelle des remous', min: 0.3, max: 8, step: 0.05, value: 2 },
            { key: 'mode', label: 'Mode', options: ['Fondu', 'Lumière'], value: 1 },
            { key: 'hue', label: 'Dérive de teinte', min: -1, max: 1, step: 0.01, value: 0.15 },
            { key: 'zoom', label: 'Aspiration', min: -0.03, max: 0.03, step: 0.0005, value: 0.004 },
        ],
        // The past carried along a swirling current (the curl of a noise
        // field, which turns without bunching up), slowly shifting hue:
        // the image leaves smoke behind it.
        glsl: `
vec4 effect(vec2 uv) {
  vec4 cur = texture(u_tex, uv);
  vec2 p = P(uv);
  vec2 q = p * u_p2 + 1.7 * vec2(cos(u_phase), sin(u_phase));
  float e = 0.02;
  float nx = vnoise(q + vec2(e, 0.0)) - vnoise(q - vec2(e, 0.0));
  float ny = vnoise(q + vec2(0.0, e)) - vnoise(q - vec2(0.0, e));
  vec2 curl = vec2(ny, -nx) / (2.0 * e);
  vec2 back = (p - curl * u_p1 * 0.0015) / (1.0 + u_p5);
  vec4 prev = texture(u_prev, UV(back));
  vec4 past = vec4(hueRotate(prev.rgb, u_p4 * 0.05), prev.a);
  return u_p3 < 0.5 ? mix(cur, past, u_p0) : max(cur, past * u_p0);
}`,
    },
    {
        type: 'polar',
        name: 'Coordonnées polaires',
        category: 'distort',
        period: 16,
        params: [
            { key: 'mode', label: 'Sens', options: ['Enrouler en cercle', 'Dérouler le cercle'], value: 0 },
            { key: 'zoom', label: 'Zoom', min: 0.2, max: 4, step: 0.01, value: 1 },
            { key: 'repeat', label: 'Répétitions', min: 1, max: 8, step: 1, value: 1 },
            { key: 'spin', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 1 },
            { key: 'twist', label: 'Torsion', min: -4, max: 4, step: 0.05, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  if (u_p0 < 0.5) {
    float r = length(p) * 2.0 / u_p1;
    float a = (atan(p.y, p.x) / 6.2831853 + 0.5) * u_p2 + u_p3 * u_phase / 6.2831853 + u_p4 * r;
    // Mirrored, so the image meets itself where the angle wraps.
    float x = abs(fract(a) * 2.0 - 1.0);
    return sharpTex(u_tex, vec2(x, 1.0 - r));
  }
  float a = (uv.x - 0.5) * 6.2831853 * u_p2 + u_p3 * u_phase + u_p4 * uv.y * 6.0;
  float r = uv.y * 0.5 * u_p1;
  return sharpTex(u_tex, UV(r * vec2(cos(a), sin(a))));
}`,
    },
    {
        type: 'tunnel',
        name: 'Tunnel',
        category: 'distort',
        period: 8,
        params: [
            { key: 'speed', label: 'Avancée par cycle (− = recul)', min: -4, max: 4, step: 1, value: 1 },
            { key: 'repeat', label: 'Répétitions', min: 1, max: 6, step: 1, value: 2 },
            { key: 'spin', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 0 },
            { key: 'depth', label: 'Profondeur', min: 0.1, max: 3, step: 0.01, value: 0.8 },
            { key: 'fog', label: 'Obscurité au fond', min: 0, max: 1, step: 0.01, value: 0.7 },
        ],
        // The image papered round the inside of a tube flying towards you.
        // The advance per cycle is doubled because the texture repeats in
        // mirror: an odd number of tiles would come back flipped.
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float r = max(length(p), 1e-3);
  float a = atan(p.y, p.x) / 6.2831853 + 0.5;
  float x = abs(fract(a * u_p1 + u_p2 * u_phase / 6.2831853) * 2.0 - 1.0);
  float y = u_p3 / r + 2.0 * u_p0 * u_phase / 6.2831853;
  vec4 s = sharpTex(u_tex, vec2(x, y));
  return vec4(s.rgb * mix(1.0, smoothstep(0.0, 0.6, r), u_p4), s.a);
}`,
    },
    {
        type: 'waves',
        name: 'Ondulation',
        category: 'distort',
        period: 6,
        params: [
            { key: 'amp', label: 'Amplitude', min: 0, max: 0.15, step: 0.001, value: 0.025 },
            { key: 'freq', label: 'Fréquence', min: 0.5, max: 40, step: 0.1, value: 6 },
            { key: 'dir', label: 'Direction', options: ['Horizontale', 'Verticale', 'Les deux', 'Croisée'], value: 0 },
            { key: 'waves', label: 'Vagues par cycle', min: 1, max: 12, step: 1, value: 1 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  int d = int(u_p2 + 0.5);
  float w = u_p3 * u_phase;
  float k = u_p1 * 6.2831853;
  vec2 off = vec2(0.0);
  if (d == 0 || d == 2) off.x = sin(p.y * k + w);
  if (d == 1 || d == 2) off.y = sin(p.x * k + w);
  if (d == 3) off = vec2(sin(p.y * k + w), cos(p.x * k - w));
  return sharpTex(u_tex, UV(p + off * u_p0));
}`,
    },
    {
        type: 'glass',
        name: 'Verre liquide',
        category: 'distort',
        period: 8,
        params: [
            { key: 'strength', label: 'Réfraction', min: 0, max: 3, step: 0.01, value: 0.8 },
            { key: 'smooth', label: 'Douceur (px)', min: 1, max: 60, step: 0.5, value: 10 },
            { key: 'chroma', label: 'Dispersion', min: 0, max: 1, step: 0.01, value: 0.3 },
            { key: 'shine', label: 'Reflet', min: 0, max: 1, step: 0.01, value: 0.25 },
            { key: 'pulse', label: 'Respiration', min: 0, max: 1, step: 0.01, value: 0.3 },
        ],
        // The image's own brightness read as the relief of a sheet of glass
        // laid on it: light bends along the slopes (a little more for red
        // than for blue) and catches on them.
        blur: { radius: (p) => p.smooth, max: (p) => p.smooth },
        glsl: `
vec4 effect(vec2 uv) {
  vec2 px = 3.0 / u_res * (u_res.y / 1080.0);
  float lx = luma(texture(u_blur, uv + vec2(px.x, 0.0)).rgb) - luma(texture(u_blur, uv - vec2(px.x, 0.0)).rgb);
  float ly = luma(texture(u_blur, uv + vec2(0.0, px.y)).rgb) - luma(texture(u_blur, uv - vec2(0.0, px.y)).rgb);
  vec2 slope = vec2(lx, ly);
  vec2 d = slope * u_p0 * 0.08 * mix(1.0, 0.75 + 0.25 * sin(u_phase), u_p4);
  vec4 r = sharpTex(u_tex, uv + d * (1.0 + u_p2));
  vec4 g = sharpTex(u_tex, uv + d);
  vec4 b = sharpTex(u_tex, uv + d * (1.0 - u_p2));
  float spec = pow(clamp(dot(normalize(vec3(-slope * 6.0, 1.0)), normalize(vec3(-0.5, 0.6, 1.0))), 0.0, 1.0), 24.0);
  return vec4(vec3(r.r, g.g, b.b) + spec * u_p3, max(g.a, max(r.a, b.a)));
}`,
    },
    {
        type: 'prism',
        name: 'Prisme',
        category: 'color',
        period: 10,
        params: [
            { key: 'amount', label: 'Écart', min: 0, max: 0.08, step: 0.0005, value: 0.015 },
            { key: 'scale', label: 'Échelle', min: 0.3, max: 8, step: 0.05, value: 1.5 },
            { key: 'reach', label: 'Course', min: 0.2, max: 4, step: 0.05, value: 1.2 },
        ],
        // Red, green and blue each pushed by its own drifting noise field.
        glsl: `
vec2 field(vec2 q, float o) {
  vec2 c = u_p2 * vec2(cos(u_phase + o), sin(u_phase + o));
  return vec2(vnoise(q + c), vnoise(q + c + vec2(5.2, 1.3))) - 0.5;
}
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  vec2 q = p * u_p1;
  vec4 r = sharpTex(u_tex, UV(p + field(q, 0.0) * u_p0 * 2.0));
  vec4 g = sharpTex(u_tex, UV(p + field(q, 2.1) * u_p0 * 2.0));
  vec4 b = sharpTex(u_tex, UV(p + field(q, 4.2) * u_p0 * 2.0));
  return vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`,
    },
    {
        type: 'stretch',
        name: 'Étirement de pixels',
        category: 'texture',
        period: 8,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.6 },
            { key: 'length', label: 'Longueur', min: 0, max: 0.6, step: 0.005, value: 0.18 },
            { key: 'angle', label: 'Direction (°)', min: 0, max: 360, step: 1, value: 270 },
            { key: 'pulse', label: 'Respiration', min: 0, max: 1, step: 0.01, value: 0.5 },
            { key: 'which', label: 'Étirer', options: ['Les clairs', 'Les sombres'], value: 0 },
        ],
        // Each pixel takes the nearest pixel upstream that passes the
        // threshold: light (or dark) runs in streaks, the pixel-sort look.
        glsl: `
vec4 effect(vec2 uv) {
  float len = u_p1 * mix(1.0, 0.5 - 0.5 * cos(u_phase), u_p3);
  vec2 dir = vec2(cos(radians(u_p2)), sin(radians(u_p2))) / vec2(aspect(), 1.0);
  vec4 c = texture(u_tex, uv);
  for (int i = 1; i <= 64; i++) {
    vec4 s = texture(u_tex, uv - dir * len * float(i) / 64.0);
    float l = luma(s.rgb);
    if (u_p4 < 0.5 ? l > u_p0 : l < u_p0) {
      c = s;
      break;
    }
  }
  return c;
}`,
    },
    // ------------------------------------------------------------ vintage
    {
        type: 'crt',
        name: 'Écran CRT',
        category: 'vintage',
        period: 2,
        params: [
            { key: 'curve', label: 'Courbure', min: 0, max: 0.5, step: 0.005, value: 0.12 },
            { key: 'scan', label: 'Lignes de balayage', min: 0, max: 1, step: 0.01, value: 0.45 },
            { key: 'lines', label: 'Nombre de lignes', min: 120, max: 1080, step: 2, value: 480 },
            { key: 'mask', label: 'Masque de phosphore', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'glow', label: 'Lueur', min: 0, max: 2, step: 0.01, value: 0.6 },
            { key: 'flicker', label: 'Scintillement', min: 0, max: 0.3, step: 0.005, value: 0.04 },
        ],
        // A tube television: bulging glass, dark lines between the scanned
        // ones, the red-green-blue stripes of an aperture grille, phosphor
        // glow, a faint flicker, dark rounded edges.
        blur: { radius: () => 10, max: () => 10 },
        glsl: `
vec4 effect(vec2 uv) {
  vec2 q = uv * 2.0 - 1.0;
  q *= 1.0 + u_p0 * dot(q, q) * 0.5;
  vec2 c = q * 0.5 + 0.5;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.01), c) * smoothstep(vec2(0.0), vec2(0.01), 1.0 - c);
  vec4 s = sharpTex(u_tex, c);
  vec3 col = s.rgb + texture(u_blur, c).rgb * u_p4 * 0.5;
  float line = 0.5 + 0.5 * cos(c.y * u_p2 * 6.2831853);
  col *= 1.0 - u_p1 * (1.0 - line);
  float m = mod(floor(gl_FragCoord.x / max(1.0, u_res.y / 720.0)), 3.0);
  vec3 mask = m < 0.5 ? vec3(1.0, 0.35, 0.35) : m < 1.5 ? vec3(0.35, 1.0, 0.35) : vec3(0.35, 0.35, 1.0);
  col *= mix(vec3(1.0), mask * 1.6, u_p3);
  col *= 1.0 - u_p5 * (0.5 + 0.5 * sin(u_phase * 7.0));
  col *= 1.0 - 0.18 * dot(q, q);
  float tube = edge.x * edge.y;
  return vec4(clamp(col * tube, 0.0, 1.0), s.a * tube);
}`,
    },
    {
        type: 'film',
        name: 'Film Super 8',
        category: 'vintage',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'weave', label: 'Instabilité', min: 0, max: 0.012, step: 0.0002, value: 0.003 },
            { key: 'flicker', label: 'Papillotement', min: 0, max: 0.4, step: 0.005, value: 0.08 },
            { key: 'dust', label: 'Poussières', min: 0, max: 1, step: 0.01, value: 0.5 },
            { key: 'scratches', label: 'Rayures', min: 0, max: 1, step: 0.01, value: 0.4 },
            { key: 'fade', label: 'Délavé', min: 0, max: 1, step: 0.01, value: 0.45 },
            { key: 'warmth', label: 'Chaleur', min: -1, max: 1, step: 0.01, value: 0.4 },
        ],
        // Home movie film: 18 frames a second of gate weave and flicker,
        // dust specks and scratches, lifted blacks and a warm cast. All
        // drawn from the frame number, so every pass of the loop repeats.
        glsl: `
vec4 effect(vec2 uv) {
  float n = max(1.0, floor(u_loop * 18.0 + 0.5));
  float f = mod(floor(u_time / u_loop * n), n);
  vec2 jitter = (vec2(ihash(vec2(f, 1.0), 7.0), ihash(vec2(f, 2.0), 7.0)) - 0.5) * u_p0 * vec2(1.0, 0.4);
  vec3 c = sharpTex(u_tex, uv + jitter).rgb;
  c *= 1.0 + (ihash(vec2(f, 3.0), 9.0) - 0.5) * u_p1 * 2.0;
  c = mix(c, c * 0.82 + 0.1, u_p4);
  c *= vec3(1.0 + 0.08 * u_p5, 1.0 + 0.02 * u_p5, 1.0 - 0.1 * u_p5);
  vec2 p = P(uv);
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    if (ihash(vec2(f, fi), 11.0) > u_p2) continue;
    vec2 at = (vec2(ihash(vec2(f, fi), 12.0), ihash(vec2(f, fi), 13.0)) - 0.5) * vec2(aspect(), 1.0);
    float r = 0.002 + 0.006 * ihash(vec2(f, fi), 14.0);
    float d = length((p - at) * vec2(1.0, 1.0 + 2.0 * ihash(vec2(f, fi), 15.0)));
    float speck = 1.0 - smoothstep(r * 0.6, r, d);
    c = mix(c, vec3(ihash(vec2(f, fi), 16.0) > 0.5 ? 0.95 : 0.05), speck * 0.85);
  }
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float slot = floor(f / 6.0);
    if (ihash(vec2(slot, fi), 21.0) > u_p3) continue;
    float x = ihash(vec2(slot, fi), 22.0) + (ihash(vec2(f, fi), 23.0) - 0.5) * 0.004;
    float w = 0.0008 + 0.0012 * ihash(vec2(slot, fi), 24.0);
    float line = 1.0 - smoothstep(w * 0.4, w, abs(uv.x - x));
    c = mix(c, c * 0.55 + 0.35, line * 0.7);
  }
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
    },
    {
        type: 'dither',
        name: 'Dither rétro',
        category: 'vintage',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'palette', label: 'Palette', options: ['1 bit', 'Game Boy', 'CGA', 'Sépia', 'Couleurs RVB', 'Deux couleurs'], value: 1 },
            { key: 'pixel', label: 'Taille des pixels', min: 1, max: 16, step: 1, value: 3 },
            { key: 'levels', label: 'Niveaux (RVB)', min: 2, max: 8, step: 1, value: 4 },
            { key: 'contrast', label: 'Contraste', min: 0.3, max: 3, step: 0.01, value: 1.1 },
            { key: 'c0', label: 'Couleur sombre', color: true, value: '#1b0f3a' },
            { key: 'c1', label: 'Couleur claire', color: true, value: '#f0abfc' },
        ],
        // Ordered (Bayer 8 × 8) dithering down to an old machine's palette.
        glsl: `
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
vec3 pick(int pal, int i) {
  if (pal == 1) return i == 0 ? vec3(0.059, 0.22, 0.059) : i == 1 ? vec3(0.188, 0.384, 0.188) : i == 2 ? vec3(0.545, 0.675, 0.059) : vec3(0.608, 0.737, 0.059);
  if (pal == 2) return i == 0 ? vec3(0.0) : i == 1 ? vec3(0.667, 0.0, 0.667) : i == 2 ? vec3(0.0, 0.667, 0.667) : vec3(1.0);
  if (pal == 3) return i == 0 ? vec3(0.169, 0.114, 0.055) : i == 1 ? vec3(0.42, 0.267, 0.137) : i == 2 ? vec3(0.69, 0.541, 0.353) : vec3(0.945, 0.89, 0.776);
  if (pal == 5) return i == 0 ? u_c0 : u_c1;
  return vec3(float(i));
}
vec4 effect(vec2 uv) {
  float s = u_p1 * max(1.0, u_res.y / 1080.0);
  vec2 cell = floor(gl_FragCoord.xy / s);
  vec3 c = texture(u_tex, (cell + 0.5) * s / u_res).rgb;
  c = clamp((c - 0.5) * u_p3 + 0.5, 0.0, 1.0);
  float t = bayer8(cell) - 0.5;
  int pal = int(u_p0 + 0.5);
  if (pal == 4) {
    float k = u_p2 - 1.0;
    return vec4(clamp(floor(c * k + 0.5 + t) / k, 0.0, 1.0), 1.0);
  }
  float count = (pal == 0 || pal == 5) ? 2.0 : 4.0;
  int i = int(clamp(floor(luma(c) * (count - 1.0) + 0.5 + t), 0.0, count - 1.0));
  return vec4(pick(pal, i), 1.0);
}`,
    },
    {
        type: 'halftone',
        name: 'Trame (halftone)',
        category: 'vintage',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'size', label: 'Taille de trame (px)', min: 3, max: 60, step: 0.5, value: 9 },
            { key: 'angle', label: 'Angle (°)', min: 0, max: 90, step: 1, value: 45 },
            { key: 'mode', label: 'Encres', options: ['Noir', 'Couleur (CMJ)'], value: 0 },
            { key: 'spin', label: 'Tours par cycle', min: -2, max: 2, step: 1, value: 0 },
            { key: 'paper', label: 'Papier', color: true, value: '#f2ead8' },
            { key: 'ink', label: 'Encre', color: true, value: '#15101f' },
        ],
        // Printed dots: the frame sampled at the centre of each cell of a
        // turned grid, a dot as large as the cell is dark.
        glsl: `
float dotCover(float size, float ang, int ch) {
  mat2 R = rot(ang);
  vec2 q = R * gl_FragCoord.xy / size;
  vec2 cell = floor(q) + 0.5;
  vec2 centre = transpose(R) * (cell * size);
  vec3 c = texture(u_tex, centre / u_res).rgb;
  float v = ch < 0 ? luma(c) : c[ch];
  float r = sqrt(clamp(1.0 - v, 0.0, 1.0)) * 0.72;
  float d = length(q - cell);
  float aa = 1.2 / size;
  return 1.0 - smoothstep(r - aa, r + aa, d);
}
vec4 effect(vec2 uv) {
  float size = u_p0 * max(1.0, u_res.y / 1080.0);
  float ang = radians(u_p1) + u_p3 * u_phase;
  if (u_p2 < 0.5) return vec4(mix(u_c0, u_c1, dotCover(size, ang, -1)), 1.0);
  vec3 ink = vec3(1.0);
  ink *= 1.0 - dotCover(size, ang + radians(15.0), 0) * vec3(1.0, 0.0, 0.0);
  ink *= 1.0 - dotCover(size, ang + radians(75.0), 1) * vec3(0.0, 1.0, 0.0);
  ink *= 1.0 - dotCover(size, ang, 2) * vec3(0.0, 0.0, 1.0);
  return vec4(u_c0 * ink, 1.0);
}`,
    },
    {
        type: 'ghost',
        name: 'Fantôme (écho de signal)',
        category: 'vintage',
        period: 6,
        params: [
            { key: 'offset', label: 'Décalage', min: 0, max: 0.1, step: 0.0005, value: 0.02 },
            { key: 'strength', label: 'Intensité', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'count', label: 'Échos', min: 1, max: 4, step: 1, value: 2 },
            { key: 'wobble', label: 'Flottement', min: 0, max: 1, step: 0.01, value: 0.3 },
        ],
        // The doubled outlines of a weak aerial signal: the picture again,
        // shifted right, fainter each time.
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  float o = u_p0 * (1.0 + u_p3 * 0.5 * sin(u_phase));
  float w = 1.0;
  vec3 acc = s.rgb;
  float a = s.a;
  for (int i = 1; i <= 4; i++) {
    if (float(i) > u_p2) break;
    w *= u_p1;
    vec4 g = texture(u_tex, uv - vec2(o * float(i), 0.0));
    acc += (g.rgb - 0.35) * w;
    a = max(a, g.a * w);
  }
  return vec4(clamp(acc, 0.0, 1.0), a);
}`,
    },
    // ------------------------------------------------------------- detail
    {
        type: 'sharpen',
        name: 'Netteté',
        category: 'detail',
        alpha: 'keep',
        period: 10,
        timeless: true,
        params: [
            { key: 'amount', label: 'Intensité', min: 0, max: 4, step: 0.01, value: 1.2 },
            { key: 'radius', label: 'Rayon (px)', min: 0.5, max: 6, step: 0.1, value: 1.4 },
            { key: 'threshold', label: 'Seuil (épargne le bruit)', min: 0, max: 0.15, step: 0.002, value: 0.01 },
            { key: 'colour', label: 'Détail des couleurs', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        // Unsharp mask: the picture plus its fine detail (itself minus a
        // slightly blurred copy), scaled. On brightness by default, so edges
        // gain no coloured fringe; differences under the threshold, mostly
        // noise and compression, are left alone. The radius is the blur's
        // spread (sigma), the chain's own radius three of those: given as
        // is, a 1.4 px radius blurred over half a pixel and the effect did
        // next to nothing (measured: 0.12 out of 255 changed on a frame).
        blur: { radius: (p) => p.radius * 3, max: (p) => p.radius * 3 },
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  vec3 hp = s.rgb - texture(u_blur, uv).rgb;
  float l = luma(hp);
  float k = smoothstep(u_p2, u_p2 * 2.0 + 1e-4, abs(l));
  return vec4(max(s.rgb + mix(vec3(l), hp, u_p3) * u_p0 * k, 0.0), s.a);
}`,
    },
    {
        type: 'clarity',
        name: 'Clarté (contraste local)',
        category: 'detail',
        alpha: 'keep',
        period: 10,
        timeless: true,
        params: [
            { key: 'amount', label: 'Intensité (− = adoucir)', min: -1, max: 2, step: 0.01, value: 0.6 },
            { key: 'radius', label: 'Rayon (px)', min: 8, max: 160, step: 1, value: 40 },
            { key: 'protect', label: 'Épargner ombres et lumières', min: 0, max: 1, step: 0.01, value: 0.6 },
        ],
        // Contrast between neighbouring areas rather than across the frame:
        // each pixel's brightness against a wide blur of its surroundings,
        // the gap widened (below zero: narrowed, a hazier picture). The
        // mid-tones get most of it, so blacks and whites do not clip.
        blur: { radius: (p) => p.radius, max: (p) => p.radius },
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  float l = luma(s.rgb);
  float d = l - luma(texture(u_blur, uv).rgb);
  float mid = 1.0 - u_p2 * pow(abs(2.0 * l - 1.0), 2.0);
  return vec4(clamp(s.rgb + d * u_p0 * mid, 0.0, 1.0), s.a);
}`,
    },
    // ------------------------------------------------------- more light
    {
        type: 'godrays',
        name: 'Rayons de lumière',
        category: 'light',
        alpha: 'light',
        period: 16,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.5 },
            { key: 'length', label: 'Longueur', min: 0, max: 1, step: 0.01, value: 0.45 },
            { key: 'intensity', label: 'Intensité', min: 0, max: 4, step: 0.01, value: 1.6 },
            { key: 'drift', label: 'Course de la source', min: 0, max: 0.6, step: 0.01, value: 0.15 },
            { key: 'cx', label: 'Source X', min: -0.6, max: 0.6, step: 0.01, value: 0 },
            { key: 'cy', label: 'Source Y', min: -0.6, max: 0.6, step: 0.01, value: 0.25 },
            { key: 'tint', label: 'Teinte', color: true, value: '#ffe8c4' },
        ],
        // Shafts of light, as through haze: the bright parts drawn out along
        // lines running from a source (which turns on a small circle with
        // the cycle), fading with distance.
        blur: {
            radius: () => 3,
            max: () => 3,
            prefilter: (p) => ({ threshold: p.threshold, knee: 0.15 }),
        },
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  vec2 src = vec2(u_p4 * aspect(), u_p5) + 0.5 * u_p3 * vec2(aspect() * cos(u_phase), sin(u_phase));
  vec2 p = P(uv);
  vec2 d = (p - src) * u_p1 / 48.0;
  vec2 q = p - d * ihash(gl_FragCoord.xy, u_frame);
  vec3 acc = vec3(0.0);
  float w = 1.0, wsum = 0.0;
  for (int i = 0; i < 48; i++) {
    acc += texture(u_blur, UV(q)).rgb * w;
    wsum += w;
    w *= 0.96;
    q -= d;
  }
  vec3 rays = acc / max(wsum, 1e-4) * u_p2 * u_c0;
  return vec4(screen(s.rgb, clamp(rays, 0.0, 1.0)), s.a);
}`,
    },
    {
        type: 'anamorphic',
        name: 'Flare anamorphique',
        category: 'light',
        alpha: 'light',
        period: 10,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.6 },
            { key: 'length', label: 'Longueur', min: 0.02, max: 1, step: 0.01, value: 0.4 },
            { key: 'intensity', label: 'Intensité', min: 0, max: 4, step: 0.01, value: 1.8 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
            { key: 'tint', label: 'Teinte', color: true, value: '#5aa9ff' },
        ],
        // The streaks of an anamorphic lens: each highlight drawn out
        // sideways in a thin line, blue by default.
        blur: {
            radius: () => 2,
            max: () => 2,
            prefilter: (p) => ({ threshold: p.threshold, knee: 0.1 }),
        },
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  float reach = u_p1 * (1.0 - u_p3 * (0.5 - 0.5 * cos(u_phase)));
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = -24; i <= 24; i++) {
    float f = float(i) / 24.0;
    float w = exp(-abs(f) * 4.0);
    acc += texture(u_blur, uv + vec2(f * reach, 0.0)).rgb * w;
    wsum += w;
  }
  vec3 streak = vec3(luma(acc / wsum)) * u_c0 * u_p2 * 3.0;
  return vec4(screen(s.rgb, clamp(streak, 0.0, 1.0)), s.a);
}`,
    },
    // ------------------------------------------------------- more colour
    {
        type: 'solarize',
        name: 'Solarisation',
        category: 'color',
        alpha: 'keep',
        period: 12,
        params: [
            { key: 'threshold', label: 'Seuil', min: 0, max: 1, step: 0.01, value: 0.55 },
            { key: 'softness', label: 'Douceur', min: 0, max: 0.5, step: 0.01, value: 0.08 },
            { key: 'sweep', label: 'Balayage du seuil', min: 0, max: 0.5, step: 0.01, value: 0 },
            { key: 'mode', label: 'Sur', options: ['Chaque couleur', 'La luminosité'], value: 0 },
        ],
        // The darkroom accident (Sabattier): past a threshold the tones turn
        // back, the brightest going dark again, an edge where they turn.
        glsl: `
vec3 turn(vec3 c, float t, float s) {
  return mix(c, 2.0 * t - c, smoothstep(t - s, t + s, c));
}
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  float t = clamp(u_p0 + u_p2 * sin(u_phase), 0.02, 0.98);
  vec3 c;
  if (u_p3 < 0.5) c = turn(s.rgb, t, u_p1 + 1e-3);
  else {
    float l = luma(s.rgb);
    c = s.rgb + (turn(vec3(l), t, u_p1 + 1e-3).x - l);
  }
  return vec4(clamp(c, 0.0, 1.0), s.a);
}`,
    },
    {
        type: 'thermal',
        name: 'Caméra thermique',
        category: 'color',
        alpha: 'keep',
        period: 12,
        params: [
            { key: 'contrast', label: 'Contraste', min: 0.3, max: 3, step: 0.01, value: 1.2 },
            { key: 'offset', label: 'Décalage', min: -0.5, max: 0.5, step: 0.005, value: 0 },
            { key: 'cycle', label: 'Défilement par cycle', min: -3, max: 3, step: 1, value: 0 },
            { key: 'keep', label: 'Image d’origine', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        // Brightness read as heat: black, deep blue, violet, red, orange,
        // yellow, white, an infrared camera's palette. With Défilement the
        // palette slides through the image and comes back round.
        glsl: `
vec3 heat(float x) {
  x = clamp(x, 0.0, 1.0) * 6.0;
  if (x < 1.0) return mix(vec3(0.0, 0.0, 0.02), vec3(0.13, 0.0, 0.42), x);
  if (x < 2.0) return mix(vec3(0.13, 0.0, 0.42), vec3(0.55, 0.0, 0.62), x - 1.0);
  if (x < 3.0) return mix(vec3(0.55, 0.0, 0.62), vec3(0.92, 0.12, 0.22), x - 2.0);
  if (x < 4.0) return mix(vec3(0.92, 0.12, 0.22), vec3(1.0, 0.55, 0.0), x - 3.0);
  if (x < 5.0) return mix(vec3(1.0, 0.55, 0.0), vec3(1.0, 0.92, 0.25), x - 4.0);
  return mix(vec3(1.0, 0.92, 0.25), vec3(1.0), x - 5.0);
}
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  float l = clamp((luma(s.rgb) - 0.5 + u_p1) * u_p0 + 0.5, 0.0, 1.0);
  if (abs(u_p2) > 0.5) {
    float x = fract(l * 0.5 + u_p2 * u_phase / 6.2831853);
    l = 1.0 - abs(1.0 - 2.0 * x);
  }
  return vec4(mix(heat(l), s.rgb, u_p3), s.a);
}`,
    },
    {
        type: 'negative',
        name: 'Négatif',
        category: 'color',
        alpha: 'keep',
        period: 8,
        params: [
            { key: 'mode', label: 'Inverser', options: ['Les couleurs', 'La luminosité seule'], value: 0 },
            { key: 'flash', label: 'Bascules par cycle (0 : fixe)', min: 0, max: 16, step: 1, value: 0 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  vec3 c = u_p0 < 0.5 ? 1.0 - s.rgb : s.rgb + (1.0 - 2.0 * luma(s.rgb));
  float on = u_p1 > 0.5 ? step(0.0, sin(u_p1 * u_phase)) : 1.0;
  return vec4(mix(s.rgb, clamp(c, 0.0, 1.0), on), s.a);
}`,
    },
    // ------------------------------------------------------ more texture
    {
        type: 'isolines',
        name: 'Isolignes',
        category: 'texture',
        alpha: 'keep',
        period: 12,
        params: [
            { key: 'levels', label: 'Nombre de lignes', min: 3, max: 60, step: 1, value: 14 },
            { key: 'width', label: 'Épaisseur', min: 0.3, max: 4, step: 0.05, value: 1.2 },
            { key: 'flow', label: 'Défilement par cycle', min: -4, max: 4, step: 1, value: 1 },
            { key: 'keep', label: 'Image d’origine', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'smooth', label: 'Lissage (px)', min: 0, max: 30, step: 0.5, value: 6 },
            { key: 'color', label: 'Couleur des lignes', color: true, value: '#f0abfc' },
        ],
        // Brightness drawn as the contour lines of a map, the levels sliding
        // up or down through the picture with the cycle.
        blur: { radius: (p) => p.smooth, max: (p) => p.smooth },
        glsl: `
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  float h = luma(texture(u_blur, uv).rgb) * u_p0 + u_p2 * u_phase / 6.2831853;
  float f = abs(fract(h + 0.5) - 0.5);
  float fw = fwidth(h) + 1e-4;
  float line = 1.0 - smoothstep(fw * u_p1 * 0.5, fw * (u_p1 * 0.5 + 1.0), f);
  return vec4(mix(s.rgb * u_p3, u_c0, line), s.a);
}`,
    },
    {
        type: 'hexagon',
        name: 'Mosaïque hexagonale',
        category: 'texture',
        period: 8,
        params: [
            { key: 'size', label: 'Taille (px)', min: 4, max: 160, step: 1, value: 28 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
            { key: 'gap', label: 'Joints', min: 0, max: 0.4, step: 0.005, value: 0.04 },
            { key: 'grout', label: 'Couleur des joints', color: true, value: '#0b0714' },
        ],
        // A honeycomb: each cell the colour at its centre (the cells of two
        // offset rectangular grids, whichever centre is nearer).
        glsl: `
vec4 effect(vec2 uv) {
  float s = max(2.0, u_p0 * u_res.y / 1080.0 * mix(1.0, 0.5 + 0.5 * cos(u_phase), u_p1));
  vec2 p = gl_FragCoord.xy / s;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(p, r) - 0.5 * r;
  vec2 b = mod(p - 0.5 * r, r) - 0.5 * r;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec4 c = texture(u_tex, (p - g) * s / u_res);
  vec2 q = abs(g);
  float edge = max(q.x, dot(q, vec2(0.5, 0.8660254)));
  float joint = smoothstep(0.5 - u_p2 - 0.02, 0.5 - u_p2, edge) * step(0.001, u_p2);
  return vec4(mix(c.rgb, u_c0, joint), c.a);
}`,
    },
    {
        type: 'voronoi',
        name: 'Vitrail',
        category: 'texture',
        period: 12,
        params: [
            { key: 'size', label: 'Taille des cellules (px)', min: 8, max: 240, step: 1, value: 48 },
            { key: 'wander', label: 'Mouvement', min: 0, max: 1, step: 0.01, value: 0.5 },
            { key: 'lead', label: 'Plombs', min: 0, max: 0.3, step: 0.005, value: 0.06 },
            { key: 'glow', label: 'Lumière au centre', min: 0, max: 1, step: 0.01, value: 0.3 },
            { key: 'leadColor', label: 'Couleur des plombs', color: true, value: '#120a1f' },
        ],
        // Stained glass: the frame cut into irregular cells (a Voronoi
        // diagram whose points wander on small circles with the cycle), each
        // filled with the colour at its point, lit from behind, leaded.
        glsl: `
vec2 cellPoint(vec2 cell) {
  vec2 r = vec2(hash(cell), hash(cell + 17.31));
  float a = 6.2831853 * r.x + u_phase;
  return 0.5 + 0.35 * u_p1 * vec2(cos(a), sin(a)) + (r - 0.5) * 0.5 * (1.0 - u_p1);
}
vec4 effect(vec2 uv) {
  float s = max(4.0, u_p0 * u_res.y / 1080.0);
  vec2 p = gl_FragCoord.xy / s;
  vec2 ip = floor(p);
  float d1 = 1e9;
  float d2 = 1e9;
  vec2 best = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(float(x), float(y));
      vec2 pt = c + cellPoint(c);
      float d = length(p - pt);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        best = pt;
      } else if (d < d2) d2 = d;
    }
  }
  vec4 c = texture(u_tex, best * s / u_res);
  float lead = (1.0 - smoothstep(u_p2 * 0.5, u_p2 * 0.5 + 0.03, d2 - d1)) * step(0.001, u_p2);
  vec3 col = c.rgb * (1.0 + u_p3 * 0.6 * (1.0 - smoothstep(0.0, 0.7, d1)));
  return vec4(mix(col, u_c0, lead), c.a);
}`,
    },
    // ------------------------------------------------------ more distort
    {
        type: 'spiral',
        name: 'Spirale',
        category: 'distort',
        period: 12,
        params: [
            { key: 'twist', label: 'Enroulement', min: -6, max: 6, step: 0.05, value: 1.5 },
            { key: 'spin', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 1 },
            { key: 'arms', label: 'Bras', min: 1, max: 8, step: 1, value: 1 },
            { key: 'zoom', label: 'Zoom', min: 0.3, max: 3, step: 0.01, value: 1 },
        ],
        // The picture wound into a logarithmic spiral: turned the more the
        // nearer the centre, the whole turning with the cycle; with several
        // arms, the turn repeats around the centre.
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float r = max(length(p), 1e-4);
  float a = atan(p.y, p.x) + u_p0 * log(r) + u_p1 * u_phase;
  if (u_p2 > 1.5) {
    float seg = 6.2831853 / u_p2;
    a = mod(a, seg) - 0.5 * seg;
  }
  return sharpTex(u_tex, UV(r * vec2(cos(a), sin(a)) / u_p3));
}`,
    },
    // --------------------------------------------------------- more blur
    {
        type: 'motionblur',
        name: 'Flou de mouvement',
        category: 'blur',
        period: 8,
        params: [
            { key: 'length', label: 'Longueur', min: 0, max: 0.3, step: 0.001, value: 0.04 },
            { key: 'angle', label: 'Direction (°)', min: 0, max: 360, step: 1, value: 0 },
            { key: 'swing', label: 'Balancement (°)', min: 0, max: 180, step: 1, value: 0 },
            { key: 'pulse', label: 'Pulsation', min: 0, max: 1, step: 0.01, value: 0 },
        ],
        // A blur along one direction, a camera panning fast; the direction
        // can swing and the length breathe with the cycle.
        glsl: `
vec4 effect(vec2 uv) {
  float ang = radians(u_p1 + u_p2 * sin(u_phase));
  float len = u_p0 * (1.0 - u_p3 * (0.5 - 0.5 * cos(u_phase)));
  vec2 dir = vec2(cos(ang), sin(ang)) * len / vec2(aspect(), 1.0);
  float j = ihash(gl_FragCoord.xy, u_frame) - 0.5;
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 32; i++) {
    acc += texture(u_tex, uv + dir * ((float(i) + 0.5 + j) / 32.0 - 0.5));
  }
  return acc / 32.0;
}`,
    },
    // ------------------------------------------------------ more vintage
    {
        type: 'ascii',
        name: 'ASCII',
        category: 'vintage',
        alpha: 'keep',
        period: 10,
        timeless: true,
        params: [
            { key: 'size', label: 'Taille des caractères (px)', min: 4, max: 48, step: 1, value: 12 },
            { key: 'mode', label: 'Couleur', options: ['Celle de l’image', 'Phosphore vert', 'La couleur choisie'], value: 0 },
            { key: 'contrast', label: 'Contraste', min: 0.3, max: 3, step: 0.01, value: 1.2 },
            { key: 'background', label: 'Fond', min: 0, max: 1, step: 0.01, value: 0.08 },
            { key: 'ink', label: 'Couleur choisie', color: true, value: '#bdabe8' },
        ],
        // The picture typed out: each cell a character from the space (the
        // darkest) to @ (the brightest), drawn from a 5 × 5 bitmap packed in
        // an integer, top row first.
        glsl: `
const int GLYPHS[10] = int[10](0, 4194304, 131200, 14336, 145536, 459200, 15254976, 27070835, 11512810, 15652782);
vec4 effect(vec2 uv) {
  float s = max(3.0, u_p0 * u_res.y / 1080.0);
  vec2 cell = floor(gl_FragCoord.xy / s);
  vec2 f = fract(gl_FragCoord.xy / s);
  vec4 c = texture(u_tex, (cell + 0.5) * s / u_res);
  float l = clamp((luma(c.rgb) - 0.5) * u_p2 + 0.5, 0.0, 1.0);
  int g = GLYPHS[int(clamp(floor(l * 10.0), 0.0, 9.0))];
  int col = int(floor(f.x * 7.0)) - 1;
  int row = 4 - (int(floor(f.y * 7.0)) - 1);
  float on = 0.0;
  if (col >= 0 && col <= 4 && row >= 0 && row <= 4) on = float((g >> (row * 5 + col)) & 1);
  vec3 ink = u_p1 < 0.5 ? c.rgb / max(max(c.r, max(c.g, c.b)), 0.2) : u_p1 < 1.5 ? vec3(0.25, 1.0, 0.45) * (0.45 + 0.55 * l) : u_c0;
  return vec4(mix(c.rgb * u_p3, ink, on), c.a);
}`,
    },
    // ---------------------------------------- Color Grading & 3D LUT
    {
        type: 'colorWheels',
        name: 'Roues Chromatiques & LUT',
        category: 'color',
        alpha: 'keep',
        period: 12,
        timeless: true,
        customUI: 'colorWheels',
        params: [
            { key: 'lookPreset', label: 'Look / Étalonnage', options: [
                'Sur-mesure (Roues Lift/Gamma/Gain)',
                'Copie de projection (tirage cinéma)',
                'Tungstène 800T (halation)',
                'Lumen 250D (Doux & Cinéma)',
                'Teal & Orange Blockbuster',
                'Bleach Bypass (Argentique nerveux)',
                'Analog VHS / 90s Tape',
                'Monochrome Silver Gelatin',
            ], value: 0 },
            { key: 'liftY', label: 'Lift · Luminance Ombres', min: -0.5, max: 0.5, step: 0.005, value: 0 },
            { key: 'gammaY', label: 'Gamma · Luminance Moyens', min: -0.6, max: 0.6, step: 0.005, value: 0 },
            { key: 'gainY', label: 'Gain · Luminance Hautes Lumières', min: -0.5, max: 0.8, step: 0.005, value: 0 },
            { key: 'contrast', label: 'Contraste S-Curve', min: 0.4, max: 2.2, step: 0.01, value: 1.0 },
            { key: 'saturation', label: 'Saturation', min: 0, max: 2.2, step: 0.01, value: 1.0 },
            { key: 'temperature', label: 'Température (Froid ↔ Chaud)', min: -1, max: 1, step: 0.01, value: 0 },
            { key: 'lutStrength', label: 'Intensité LUT .cube', min: 0, max: 1, step: 0.01, value: 1.0 },
            { key: 'liftColor', label: 'Teinte Lift (Ombres)', color: true, value: '#808080' },
            { key: 'gammaColor', label: 'Teinte Gamma (Tons moyens)', color: true, value: '#808080' },
            { key: 'gainColor', label: 'Teinte Gain (Hautes lumières)', color: true, value: '#808080' },
        ],
        glsl: `
vec3 applyLookPreset(vec3 c, int preset) {
  if (preset == 1) {
    // Projection print: deep rich shadows with subtle cyan-blue toe, warm golden highlights
    float l = luma(c);
    vec3 toe = vec3(0.92, 0.97, 1.06);
    vec3 shldr = vec3(1.06, 1.01, 0.90);
    c = mix(c * toe, c * shldr, smoothstep(0.15, 0.85, l));
    c = smoothstep(-0.02, 1.02, c);
  } else if (preset == 2) {
    // Tungsten 800: cool shadows/mids + halation-like warm red-amber highlights
    float l = luma(c);
    c = mix(c * vec3(0.84, 0.96, 1.12), c * vec3(1.12, 0.96, 0.86), smoothstep(0.25, 0.88, l));
    c.r += pow(max(0.0, l - 0.55), 2.0) * 0.22;
  } else if (preset == 3) {
    // Lumen 250D: lifted soft blacks, pastel foliage & skin tones, gentle roll-off
    c = mix(vec3(0.03, 0.035, 0.04), vec3(0.95, 0.96, 0.94), clamp(c, 0.0, 1.0));
    float l = luma(c);
    c = mix(vec3(l), c, 0.86);
  } else if (preset == 4) {
    // Teal & Orange
    float l = luma(c);
    vec3 shadowTeal = vec3(0.0, 0.14, 0.20) * (1.0 - l);
    vec3 hiOrange = vec3(1.08, 0.94, 0.80);
    c = clamp(c * mix(vec3(0.85, 0.98, 1.08), hiOrange, smoothstep(0.2, 0.8, l)) + shadowTeal * 0.35, 0.0, 1.0);
  } else if (preset == 5) {
    // Bleach Bypass: silver retention (high contrast luma overlay + 45% desaturation)
    float l = luma(c);
    vec3 desat = mix(vec3(l), c, 0.48);
    vec3 silver = vec3(smoothstep(0.08, 0.92, l));
    c = mix(2.0 * desat * silver, 1.0 - 2.0 * (1.0 - desat) * (1.0 - silver), step(0.5, desat));
  } else if (preset == 6) {
    // Analog VHS 90s: faded magenta/cyan cast, lifted black floor
    c = vec3(0.04, 0.025, 0.055) + c * vec3(0.96, 0.92, 1.02);
  } else if (preset == 7) {
    // Monochrome Silver Gelatin: rich panchromatic B&W with warm selenium shadow tone
    float l = dot(c, vec3(0.28, 0.62, 0.10));
    l = smoothstep(0.03, 0.97, l);
    c = vec3(l) * mix(vec3(0.96, 0.95, 0.98), vec3(1.02, 1.0, 0.96), l);
  }
  return clamp(c, 0.0, 1.0);
}

vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  vec3 c = s.rgb;

  // 1. Lift / Gamma / Gain Color Wheels
  // Neutral wheel colour is #808080 (~0.502). Offset from 0.502 gives RGB color vector.
  vec3 liftVec = (u_c0 - vec3(0.50196)) * 0.85 + vec3(u_p1);
  vec3 gammaVec = (u_c1 - vec3(0.50196)) * 1.15 + vec3(u_p2);
  vec3 gainVec = 1.0 + (u_c2 - vec3(0.50196)) * 1.4 + vec3(u_p3);

  // Apply Lift (shadows) and Gain (highlights)
  c = c * max(vec3(0.05), gainVec) + liftVec * (1.0 - c);
  c = max(c, vec3(0.0));

  // Apply Gamma (midtones power law)
  vec3 gammaExp = pow(vec3(2.0), -gammaVec * 1.6);
  c = pow(max(c, vec3(1e-5)), gammaExp);

  // 2. Temperature (Cool <-> Warm)
  c.r += u_p6 * 0.12;
  c.g += u_p6 * 0.02;
  c.b -= u_p6 * 0.12;

  // 3. S-Curve Contrast around 0.435 pivot
  c = (c - 0.435) * u_p4 + 0.435;
  c = clamp(c, 0.0, 1.0);

  // 4. Saturation
  float l = luma(c);
  c = clamp(mix(vec3(l), c, u_p5), 0.0, 1.0);

  // 5. Film Look Preset
  int preset = int(u_p0 + 0.5);
  if (preset > 0) {
    c = applyLookPreset(c, preset);
  }

  // 6. Imported 3D LUT (.cube) trilinear hardware evaluation
  if (u_hasLut > 0.5 && u_p7 > 0.001) {
    vec3 lutCol = sampleLut3D(u_lut, c);
    c = mix(c, lutCol, clamp(u_p7, 0.0, 1.0));
  }

  return vec4(clamp(c, 0.0, 1.0), s.a);
}`,
    },
    // ---------------------------------------- Datamosh & Optical Flow Smear
    {
        type: 'datamosh',
        name: 'Datamosh & Macroblocks',
        category: 'time',
        feedback: true,
        timeless: true,
        period: 8,
        perFrame: { hold: 'decay', amount: 'rate' },
        blur: { radius: () => 4, max: () => 4 },
        params: [
            { key: 'mode', label: 'Style de Datamosh', options: [
                'P-Frame Motion Smear (Classique)',
                'Glitch Macroblocs H.264',
                'Fonte fluide (temporelle)',
            ], value: 0 },
            { key: 'amount', label: 'Déplacement P-Frame', min: 0, max: 1.5, step: 0.01, value: 0.65 },
            { key: 'blockSize', label: 'Taille des macroblocs (px)', min: 4, max: 72, step: 1, value: 18 },
            { key: 'hold', label: 'Gel d’I-Frame (Mémoire)', min: 0.1, max: 0.99, step: 0.005, value: 0.92 },
            { key: 'threshold', label: 'Seuil de mouvement', min: 0, max: 0.5, step: 0.005, value: 0.06 },
            { key: 'chromaDrift', label: 'Dérive chromatique YUV', min: 0, max: 1, step: 0.01, value: 0.28 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  int mode = int(u_p0 + 0.5);
  float bSize = max(2.0, u_p2 * u_res.y / 1080.0);
  vec2 blockCoord = floor(gl_FragCoord.xy / bSize);
  vec2 blockCenterUv = (blockCoord + 0.5) * bSize / u_res;
  vec2 sampleUv = mode == 2 ? uv : blockCenterUv;

  // Estimate spatial optical gradient on blurred input at macroblock center
  vec2 texel = max(vec2(2.0), vec2(bSize * 0.45)) / u_res;
  float lC = luma(texture(u_blur, sampleUv).rgb);
  float lR = luma(texture(u_blur, sampleUv + vec2(texel.x, 0.0)).rgb);
  float lL = luma(texture(u_blur, sampleUv - vec2(texel.x, 0.0)).rgb);
  float lU = luma(texture(u_blur, sampleUv + vec2(0.0, texel.y)).rgb);
  float lD = luma(texture(u_blur, sampleUv - vec2(0.0, texel.y)).rgb);
  float lPrev = luma(texture(u_prev, sampleUv).rgb);

  vec2 grad = vec2(lR - lL, lU - lD);
  float dt = lC - lPrev;
  float motionMag = abs(dt);

  // Lucas-Kanade 1-block motion vector + deterministic block hash jitter
  float denom = dot(grad, grad) + 0.012;
  vec2 flow = -grad * (dt / denom);
  float rnd = ihash(blockCoord, floor(u_time * 15.0));
  if (mode == 1) {
    flow += (vec2(ihash(blockCoord, 11.0), ihash(blockCoord, 27.0)) - 0.5) * step(0.65, rnd + motionMag) * 0.4;
  }

  vec2 shift = clamp(flow * u_p1 * 0.065, vec2(-0.08), vec2(0.08));
  vec4 prevSample = texture(u_prev, clamp(uv + shift, 0.001, 0.999));
  vec4 curSample = texture(u_tex, uv);

  // Chroma YUV drift inside moshed macroblocks
  if (u_p5 > 0.001) {
    float rCh = texture(u_prev, clamp(uv + shift * (1.0 + 0.45 * u_p5), 0.001, 0.999)).r;
    float bCh = texture(u_prev, clamp(uv + shift * (1.0 - 0.45 * u_p5), 0.001, 0.999)).b;
    prevSample.r = mix(prevSample.r, rCh, u_p5);
    prevSample.b = mix(prevSample.b, bCh, u_p5);
  }

  // Where motion exceeds threshold or during I-frame refresh, blend or smear
  float activeMosh = smoothstep(u_p4 * 0.5, u_p4 + 0.08, motionMag);
  float keepPrev = clamp(u_p3 * (0.55 + 0.45 * activeMosh), 0.0, 0.992);
  if (mode == 1 && rnd > 0.94 && activeMosh > 0.4) {
    // Hard macroblock tile stamp from displaced previous frame
    vec2 cellInside = fract(gl_FragCoord.xy / bSize);
    vec2 tileUv = (blockCoord + cellInside) * bSize / u_res + shift * 1.5;
    prevSample = texture(u_prev, clamp(tileUv, 0.001, 0.999));
  }

  vec3 outRgb = mix(curSample.rgb, prevSample.rgb, keepPrev);
  return vec4(clamp(outRgb, 0.0, 1.0), curSample.a);
}`,
    },
    {
        type: 'opticalSmear',
        name: 'Optical Flow · Motion Smear',
        category: 'time',
        feedback: true,
        period: 10,
        perFrame: { persistence: 'decay', flow: 'rate' },
        blur: { radius: () => 6, max: () => 6 },
        params: [
            { key: 'flow', label: 'Écoulement Optical Flow', min: 0, max: 1.5, step: 0.01, value: 0.55 },
            { key: 'persistence', label: 'Persistance de la traînée', min: 0.1, max: 0.99, step: 0.005, value: 0.90 },
            { key: 'curl', label: 'Tourbillon fluide (Curl)', min: -1, max: 1, step: 0.01, value: 0.25 },
            { key: 'threshold', label: 'Seuil de mouvement', min: 0, max: 0.4, step: 0.005, value: 0.03 },
            { key: 'mode', label: 'Fusion temporelle', options: [
                'Peinture liquide (Smear)',
                'Écran lumineux (Light Trail)',
                'Écho prismatique',
            ], value: 0 },
            { key: 'tint', label: 'Teinte de la traînée', color: true, value: '#d8b4fe' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 texel = 3.5 / u_res;
  float lC = luma(texture(u_blur, uv).rgb);
  float lR = luma(texture(u_blur, uv + vec2(texel.x, 0.0)).rgb);
  float lL = luma(texture(u_blur, uv - vec2(texel.x, 0.0)).rgb);
  float lU = luma(texture(u_blur, uv + vec2(0.0, texel.y)).rgb);
  float lD = luma(texture(u_blur, uv - vec2(0.0, texel.y)).rgb);
  float lPrev = luma(texture(u_prev, uv).rgb);

  vec2 grad = vec2(lR - lL, lU - lD);
  float dt = lC - lPrev;
  vec2 opticalVel = -grad * (dt / (dot(grad, grad) + 0.008));

  // Add subtle curl-noise vorticity perpendicular to optical velocity
  vec2 p = P(uv) * 3.5;
  float n1 = vnoise(p + vec2(cos(u_phase), sin(u_phase)));
  vec2 curlVec = vec2(-opticalVel.y, opticalVel.x) * u_p2 * 1.4 + vec2(cos(n1 * 6.283), sin(n1 * 6.283)) * abs(u_p2) * 0.004;

  vec2 advect = clamp((opticalVel * u_p0 * 0.045) + curlVec, vec2(-0.05), vec2(0.05));
  vec4 cur = texture(u_tex, uv);
  vec4 prev = texture(u_prev, clamp(uv + advect, 0.001, 0.999));

  int m = int(u_p4 + 0.5);
  vec3 tintedPrev = mix(prev.rgb, prev.rgb * (0.55 + 0.65 * u_c0), 0.18);
  if (m == 2) {
    // Prismatic chromatic echo
    tintedPrev.r = texture(u_prev, clamp(uv + advect * 1.25, 0.001, 0.999)).r;
    tintedPrev.b = texture(u_prev, clamp(uv + advect * 0.75, 0.001, 0.999)).b;
  }

  float motion = smoothstep(u_p3 * 0.4, u_p3 + 0.12, abs(dt) + length(grad) * 0.5);
  float decay = clamp(u_p1, 0.0, 0.992);

  vec3 outRgb;
  if (m == 1) {
    outRgb = max(cur.rgb, tintedPrev * decay);
  } else {
    outRgb = mix(cur.rgb, tintedPrev, decay * (0.65 + 0.35 * motion));
  }
  return vec4(clamp(outRgb, 0.0, 1.0), cur.a);
}`,
    },
    // ------------------------------------ GPU Particles, Vector Field & Dust
    {
        type: 'fluidDust',
        name: 'Particules GPU · Fluid & Dust',
        category: 'particles',
        alpha: 'light',
        period: 16,
        params: [
            { key: 'mode', label: 'Univers de Particules', options: [
                'Poussières d’objectif (Real Lens Dust)',
                'Bokeh & Auras Lumineuses (Orbs)',
                'Fluide & Fumée (Curl Noise)',
                'Champ de Vecteurs (Lignes de flux)',
                'Braises & Poussière d’Étoiles (Stardust)',
            ], value: 0 },
            { key: 'density', label: 'Densité / Nombre', min: 0.1, max: 2.0, step: 0.02, value: 1.0 },
            { key: 'size', label: 'Taille / Bokeh', min: 0.2, max: 2.5, step: 0.02, value: 1.0 },
            { key: 'turbulence', label: 'Turbulence (Champ de vecteurs)', min: 0, max: 2.0, step: 0.02, value: 0.85 },
            { key: 'speed', label: 'Vitesse du flux', min: 0, max: 3.0, step: 0.05, value: 1.0 },
            { key: 'audioReact', label: 'Impulsion Audio directe', min: 0, max: 2.0, step: 0.02, value: 0.5 },
            { key: 'color1', label: 'Couleur primaire', color: true, value: '#f5d0fe' },
            { key: 'color2', label: 'Couleur secondaire', color: true, value: '#38bdf8' },
        ],
        glsl: `
vec2 curlField(vec2 p, float phase) {
  float eps = 0.05;
  vec2 cyc = vec2(cos(phase), sin(phase)) * 1.4;
  float n1 = vnoise(p + vec2(0.0, eps) + cyc);
  float n2 = vnoise(p - vec2(0.0, eps) + cyc);
  float n3 = vnoise(p + vec2(eps, 0.0) + cyc);
  float n4 = vnoise(p - vec2(eps, 0.0) + cyc);
  return vec2(n1 - n2, -(n3 - n4)) / (2.0 * eps);
}

vec4 effect(vec2 uv) {
  vec4 base = texture(u_tex, uv);
  vec2 p = P(uv);
  int mode = int(u_p0 + 0.5);
  float audioBoost = 1.0 + u_p5 * (u_audioBands.y * 1.2 + u_audio * 0.8);
  float phase = u_phase * max(0.1, round(u_p4));
  vec2 flow = curlField(p * (1.8 + u_p3), phase) * u_p3 * 0.12 * audioBoost;

  vec3 accum = vec3(0.0);

  if (mode == 0 || mode == 1 || mode == 4) {
    // Multi-plane GPU particle layers with depth-of-field bokeh & curl advection
    int layersCount = 4;
    for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float depth = 0.55 + fk * 0.45;
      float gridScale = (mode == 1 ? 6.0 : mode == 0 ? 14.0 : 18.0) * depth * clamp(u_p1, 0.25, 2.0);
      vec2 drift = vec2(cos(phase + fk * 1.7), sin(phase * (mode == 4 ? 1.0 : 0.5) + fk * 2.3)) * (0.35 / depth);
      if (mode == 4) drift.y -= (u_phase / 6.2831853) * 2.0; // Rising embers

      vec2 q = (p + flow * (1.2 / depth) + drift) * gridScale;
      vec2 cell = floor(q);
      vec2 f = fract(q) - 0.5;

      float h1 = hash(cell + fk * 31.7);
      float h2 = hash(cell + fk * 73.1 + 9.2);
      if (h1 > clamp(0.75 - 0.28 * u_p1, 0.12, 0.88)) {
        vec2 jitter = (vec2(h1, h2) - 0.5) * 0.62;
        float ang = phase + h1 * 6.2831853;
        jitter += 0.14 * vec2(cos(ang), sin(ang));
        float d = length(f - jitter);

        float rad = (mode == 1 ? 0.34 : 0.18) * u_p2 * (0.5 + 0.7 * h2) * sqrt(audioBoost);
        float particle = 0.0;
        if (mode == 1) {
          // Soft bokeh disc with subtle bright rim
          float disc = 1.0 - smoothstep(rad * 0.75, rad, d);
          float rim = smoothstep(rad * 0.55, rad * 0.88, d) * disc;
          particle = (disc * 0.55 + rim * 0.75) * (0.45 + 0.55 * sin(phase + h1 * 12.0));
        } else if (mode == 0) {
          // Organic lens dust speck & out-of-focus mote
          float core = exp(-d * d / max(1e-4, rad * rad * 0.18));
          float halo = (1.0 - smoothstep(0.0, rad, d)) * 0.35;
          particle = (core + halo) * (0.5 + 0.5 * cos(phase + h2 * 9.0));
        } else {
          // Glowing stardust / ember spark
          float spark = pow(max(0.0, 1.0 - d / max(1e-3, rad)), 2.4);
          particle = spark * (0.6 + 0.6 * sin(phase * 2.0 + h1 * 15.0));
        }
        vec3 col = mix(u_c0, u_c1, fract(h1 * 3.7 + fk * 0.25));
        accum += col * particle * (1.15 / depth);
      }
    }
  } else if (mode == 2) {
    // Curl-Noise Fluid & Atmospheric Smoke
    vec2 q = p * (2.2 * u_p1) + flow * 2.4;
    float f = 0.0;
    float amp = 0.55;
    vec2 shift = vec2(cos(phase), sin(phase)) * 0.8;
    for (int i = 0; i < 4; i++) {
      f += amp * vnoise(q + shift);
      q = rot(0.65) * q * 2.02 + flow * 1.5;
      amp *= 0.5;
    }
    float smoke = smoothstep(0.28, 0.82, f * u_p2) * audioBoost;
    accum = mix(u_c0, u_c1, clamp(f * 1.2, 0.0, 1.0)) * smoke * 0.85;
  } else if (mode == 3) {
    // Topological Vector Field & Glowing Streamlines
    vec2 q = p * (4.0 * u_p1) + flow * 3.2;
    vec2 v = curlField(q * 0.6, phase);
    float stream = sin(dot(q, vec2(1.8, 1.8)) + length(v) * (2.5 + u_p3 * 2.0) - phase * 2.0);
    float line = pow(max(0.0, stream), 6.0 / max(0.3, u_p2));
    float nodes = smoothstep(0.75, 0.98, sin(q.x * 3.14159) * sin(q.y * 3.14159));
    accum = mix(u_c0, u_c1, 0.5 + 0.5 * sin(length(v) + phase)) * (line * 0.85 + nodes * 0.45) * audioBoost;
  }

  vec3 outRgb = screen(base.rgb, clamp(accum, 0.0, 1.5));
  return vec4(clamp(outRgb, 0.0, 1.0), base.a);
}`,
    },
    // ========================================================================
    // v1.8.0 — Pack scène & néon (8 shaders)
    // ========================================================================
    {
        type: 'pulseSphere',
        name: 'Scène · Sphère pulsée 3D',
        category: 'distort',
        period: 8,
        params: [
            { key: 'radius', label: 'Rayon', min: 0.15, max: 0.85, step: 0.01, value: 0.42 },
            { key: 'extrude', label: 'Relief', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'spins', label: 'Tours par cycle', min: -3, max: 3, step: 1, value: 1 },
            { key: 'tilt', label: 'Angle (°)', min: -80, max: 80, step: 1, value: 18 },
            { key: 'bgMix', label: 'Fond', min: 0, max: 1, step: 0.01, value: 0.25 },
            { key: 'audioReact', label: 'Réactivité Audio', min: 0, max: 1.5, step: 0.01, value: 0.45 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float audioBoost = 1.0 + u_p5 * (u_audioBands.y * 0.28 + u_audio * 0.15);
  float R = u_p0 * audioBoost;
  float r2 = dot(p, p);
  vec4 bg = texture(u_tex, uv);
  if (r2 > R * R * 1.35) {
    return vec4(bg.rgb * u_p4, mix(0.0, bg.a, u_p4));
  }
  float normR2 = r2 / max(1e-5, R * R);
  if (normR2 > 1.0) {
    float aura = exp(-(sqrt(normR2) - 1.0) * 14.0);
    vec3 rimAura = bg.rgb * (0.4 + 0.9 * aura);
    return vec4(mix(bg.rgb * u_p4, rimAura, aura * 0.65), clamp(mix(0.0, bg.a, u_p4) + aura * 0.45, 0.0, 1.0));
  }
  vec3 sp = vec3(p / R, sqrt(max(0.0, 1.0 - normR2)));
  // Tilt around X then spin around Y
  float tiltRad = u_p3 * 0.01745329;
  float ct = cos(tiltRad), st = sin(tiltRad);
  sp.yz = mat2(ct, -st, st, ct) * sp.yz;
  float yaw = u_phase * u_p2;
  float cy = cos(yaw), sy = sin(yaw);
  vec3 wp = sp;
  wp.xz = mat2(cy, -sy, sy, cy) * wp.xz;

  float lon = atan(wp.x, wp.z) / 6.2831853 + 0.5;
  float lat = acos(clamp(wp.y, -1.0, 1.0)) / 3.14159265;
  vec2 sphUv = vec2(fract(lon), clamp(1.0 - lat, 0.002, 0.998));

  // Luma relief displacement (pulsing sphere extrusion feel)
  float hLum = luma(texture(u_tex, sphUv).rgb);
  vec2 dispUv = clamp(sphUv + sp.xy * (hLum - 0.5) * u_p1 * 0.14, 0.002, 0.998);
  vec4 samp = sharpTex(u_tex, dispUv);

  vec3 L = normalize(vec3(0.45, 0.62, 0.85));
  float diff = 0.35 + 0.72 * max(0.0, dot(sp, L));
  float spec = pow(max(0.0, dot(reflect(-L, sp), vec3(0.0, 0.0, 1.0))), 28.0);
  float edgeAA = 1.0 - smoothstep(0.96, 1.0, sqrt(normR2));
  vec3 lit = samp.rgb * diff + vec3(1.0) * spec * 0.38;
  vec3 outCol = mix(bg.rgb * u_p4, lit, edgeAA);
  return vec4(clamp(outCol, 0.0, 1.0), clamp(mix(0.0, bg.a, u_p4) + edgeAA * samp.a, 0.0, 1.0));
}`,
    },
    {
        type: 'slitscan',
        name: 'Scène · Slitscan temporel',
        category: 'time',
        feedback: true,
        period: 6,
        perFrame: { hold: 'decay' },
        params: [
            { key: 'direction', label: 'Sens', options: ['Horizontale', 'Verticale', 'Depuis le centre'], value: 0 },
            { key: 'speed', label: 'Vitesse', min: 0.2, max: 4, step: 0.05, value: 1.0 },
            { key: 'slitWidth', label: 'Largeur', min: 0.01, max: 0.35, step: 0.005, value: 0.08 },
            { key: 'hold', label: 'Persistance', min: 0.5, max: 0.995, step: 0.005, value: 0.965 },
            { key: 'wave', label: 'Ondulation', min: 0, max: 0.5, step: 0.01, value: 0.08 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  int dir = int(u_p0 + 0.5);
  float cyc = fract((u_phase / 6.2831853) * max(1.0, floor(u_p1 + 0.5)));
  float coord = dir == 0 ? uv.x : dir == 1 ? uv.y : length(P(uv)) * 1.4;
  coord += sin((dir == 0 ? uv.y : uv.x) * 9.0 + u_phase) * u_p4 * 0.15;

  // Moving slit writes fresh input; outside slit shifts & preserves temporal scan history!
  float dSlit = abs(fract(coord - cyc + 0.5) - 0.5);
  float writeMask = 1.0 - smoothstep(u_p2 * 0.35, u_p2, dSlit);

  vec2 drift = dir == 0
    ? vec2(-0.0035 * u_p1, 0.0)
    : dir == 1
      ? vec2(0.0, -0.0035 * u_p1)
      : normalize(P(uv) + vec2(1e-5)) * 0.003 * u_p1;

  vec4 cur = texture(u_tex, uv);
  vec4 prev = texture(u_prev, clamp(uv + drift, 0.001, 0.999));
  vec3 col = mix(prev.rgb * u_p3 + cur.rgb * (1.0 - u_p3), cur.rgb, writeMask);
  return vec4(clamp(col, 0.0, 1.0), max(cur.a, prev.a * u_p3));
}`,
    },
    {
        type: 'displacePro',
        name: 'Scène · Déplacement Luma/RGB',
        category: 'distort',
        period: 6,
        blur: { radius: () => 5, max: () => 5 },
        params: [
            { key: 'amountX', label: 'Largeur', min: -0.35, max: 0.35, step: 0.005, value: 0.08 },
            { key: 'amountY', label: 'Hauteur', min: -0.35, max: 0.35, step: 0.005, value: 0.06 },
            { key: 'lumaWeight', label: 'Force', min: 0, max: 2, step: 0.02, value: 1.0 },
            { key: 'noiseScale', label: 'Fréquence', min: 0.5, max: 16, step: 0.25, value: 4.5 },
            { key: 'rgbSplit', label: 'Séparation RVB', min: 0, max: 1, step: 0.01, value: 0.28 },
            { key: 'audioReact', label: 'Réactivité Audio', min: 0, max: 1.5, step: 0.01, value: 0.4 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec3 bCol = texture(u_blur, uv).rgb;
  float lum = luma(bCol) - 0.5;
  vec2 p = P(uv) * u_p3;
  vec2 nVec = vec2(
    vnoise(p + vec2(cos(u_phase), sin(u_phase))) - 0.5,
    vnoise(p + vec2(7.3, 2.9) - vec2(sin(u_phase), cos(u_phase))) - 0.5
  );
  float aud = 1.0 + u_p5 * (u_audioBands.y * 0.9 + u_audio * 0.5);
  vec2 shift = (vec2(bCol.r - 0.5, bCol.g - 0.5) * u_p2 + nVec * 0.85 + lum * 0.5) * vec2(u_p0, u_p1) * aud;
  vec2 mUv = 1.0 - abs(1.0 - mod(uv + shift, 2.0));
  if (u_p4 <= 0.005) {
    return sharpTex(u_tex, mUv);
  }
  vec2 split = shift * u_p4 * 0.45;
  vec4 sR = sharpTex(u_tex, 1.0 - abs(1.0 - mod(uv + shift + split, 2.0)));
  vec4 sG = sharpTex(u_tex, mUv);
  vec4 sB = sharpTex(u_tex, 1.0 - abs(1.0 - mod(uv + shift - split, 2.0)));
  return vec4(sR.r, sG.g, sB.b, max(sG.a, 0.5 * (sR.a + sB.a)));
}`,
    },
    {
        type: 'lowRes',
        name: 'Scène · Basse résolution & Bitcrush',
        category: 'vintage',
        period: 8,
        params: [
            { key: 'pixelSize', label: 'Taille des pixels', min: 1, max: 64, step: 1, value: 10 },
            { key: 'bits', label: 'Niveaux (RVB)', min: 2, max: 32, step: 1, value: 6 },
            { key: 'ledGap', label: 'Écart', min: 0, max: 0.75, step: 0.01, value: 0.22 },
            { key: 'audioReact', label: 'Réactivité Audio', min: 0, max: 1.5, step: 0.01, value: 0.35 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  float scaleFactor = u_res.y / 1080.0;
  float audCrush = 1.0 + u_p3 * u_audioBands.y * 1.4;
  float px = max(1.0, u_p0 * scaleFactor * audCrush);
  vec2 grid = u_res / px;
  vec2 cell = floor(uv * grid);
  vec2 f = fract(uv * grid) - 0.5;
  vec2 centerUv = (cell + 0.5) / grid;
  vec4 samp = texture(u_tex, clamp(centerUv, 0.001, 0.999));

  float levels = max(2.0, floor(u_p1));
  vec3 crushed = floor(samp.rgb * levels + 0.5) / levels;

  if (u_p2 > 0.01) {
    float maxHalf = 0.5 * (1.0 - u_p2 * 0.75);
    float d = max(abs(f.x), abs(f.y));
    float mask = 1.0 - smoothstep(maxHalf - 0.06, maxHalf + 0.04, d);
    crushed *= mix(1.0, mask, u_p2);
  }
  return vec4(clamp(crushed, 0.0, 1.0), samp.a);
}`,
    },
    {
        type: 'tunnel3d',
        name: 'Néon · Tunnel 3D',
        category: 'distort',
        period: 8,
        params: [
            { key: 'speed', label: 'Avancée par cycle (− = recul)', min: -4, max: 4, step: 1, value: 1 },
            { key: 'twist', label: 'Torsion', min: -3, max: 3, step: 0.05, value: 0.6 },
            { key: 'repeats', label: 'Répétitions', min: 1, max: 6, step: 1, value: 2 },
            { key: 'shape', label: 'Forme', options: ['Enrouler en cercle', 'Quatre quarts'], value: 0 },
            { key: 'fog', label: 'Obscurité au fond', min: 0, max: 1, step: 0.01, value: 0.55 },
            { key: 'glowColor', label: 'Lueur 1', color: true, value: '#38bdf8' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  int sqMode = int(u_p3 + 0.5);
  float r = sqMode == 1
    ? max(abs(p.x), abs(p.y)) * (1.0 + 0.15 * u_audioBands.y)
    : length(p) * (1.0 + 0.15 * u_audioBands.y);
  float safeR = max(r, 0.008);
  float invDepth = 0.26 / safeR;
  float ang = atan(p.y, p.x) + invDepth * u_p1 + sin(u_phase) * 0.25;

  float uCoord = fract((ang / 6.2831853) * max(1.0, floor(u_p2 + 0.5)) + 0.5);
  float vCoord = fract(invDepth - (u_phase / 6.2831853) * u_p0);
  vec2 tUv = 1.0 - abs(1.0 - mod(vec2(uCoord, vCoord) * 2.0, 2.0));

  vec4 samp = texture(u_tex, clamp(tUv, 0.002, 0.998));
  float depthFade = clamp(r * 2.6, 0.0, 1.0);
  float centerGlow = exp(-r * 9.5) * (0.65 + u_audioBands.y * 0.8);
  vec3 col = samp.rgb * mix(1.0, depthFade, u_p4) + u_c0 * centerGlow * u_p4;
  return vec4(clamp(col, 0.0, 1.0), samp.a);
}`,
    },
    {
        type: 'sliceShift',
        name: 'Néon · Tranches glissantes & Ondes',
        category: 'distort',
        period: 4,
        params: [
            { key: 'slices', label: 'Bandes', min: 2, max: 48, step: 1, value: 12 },
            { key: 'amount', label: 'Décalage', min: 0, max: 0.5, step: 0.005, value: 0.12 },
            { key: 'angle', label: 'Angle (°)', min: -90, max: 90, step: 1, value: 0 },
            { key: 'rgbSplit', label: 'Séparation RVB', min: 0, max: 1, step: 0.01, value: 0.25 },
            { key: 'audioReact', label: 'Réactivité Audio', min: 0, max: 1.5, step: 0.01, value: 0.6 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  float aRad = u_p2 * 0.01745329;
  vec2 dir = vec2(cos(aRad), sin(aRad));
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 p = uv - 0.5;

  float coord = dot(p, perp) + 0.5;
  float sliceIdx = floor(coord * u_p0);
  float h = hash(vec2(sliceIdx, 19.37));
  float alt = mod(sliceIdx, 2.0) == 0.0 ? 1.0 : -1.0;

  float aud = 1.0 + u_p4 * (u_audioBands.y * 1.35 + u_audio * 0.45);
  float wave = sin(u_phase + h * 6.2831853) * alt;
  vec2 offset = dir * (wave * u_p1 * aud);

  vec2 uvG = 1.0 - abs(1.0 - mod(uv + offset, 2.0));
  if (u_p3 <= 0.01) return sharpTex(u_tex, uvG);
  vec2 split = offset * u_p3 * 0.45;
  vec4 cR = sharpTex(u_tex, 1.0 - abs(1.0 - mod(uv + offset + split, 2.0)));
  vec4 cG = sharpTex(u_tex, uvG);
  vec4 cB = sharpTex(u_tex, 1.0 - abs(1.0 - mod(uv + offset - split, 2.0)));
  return vec4(cR.r, cG.g, cB.b, cG.a);
}`,
    },
    {
        type: 'vividPalette',
        name: 'Néon · Palette vive',
        category: 'color',
        alpha: 'keep',
        period: 8,
        params: [
            { key: 'paletteMix', label: 'Fusion', min: 0, max: 1, step: 0.01, value: 0.8 },
            { key: 'contrast', label: 'Contraste', min: 0.5, max: 2.2, step: 0.02, value: 1.15 },
            { key: 'hueScroll', label: 'Tours de teinte par cycle', min: -2, max: 2, step: 1, value: 0 },
            { key: 'mirrorQuad', label: 'Symétrie', options: ['Normal', 'Horizontale', 'Quatre quarts'], value: 0 },
            { key: 'shadowCol', label: 'Couleur sombre', color: true, value: '#0c0620' },
            { key: 'midCol', label: 'Couleur 1', color: true, value: '#a855f7' },
            { key: 'highCol', label: 'Couleur claire', color: true, value: '#38bdf8' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  int sym = int(u_p3 + 0.5);
  vec2 sUv = uv;
  if (sym == 1) sUv.x = 0.5 - abs(uv.x - 0.5);
  else if (sym == 2) sUv = vec2(0.5) - abs(uv - vec2(0.5));

  vec4 samp = sharpTex(u_tex, sUv);
  float lum = clamp((luma(samp.rgb) - 0.5) * u_p1 + 0.5, 0.0, 1.0);
  lum = clamp(lum + u_audioBands.y * 0.08, 0.0, 1.0);

  vec3 pal = lum < 0.5
    ? mix(u_c0, u_c1, lum * 2.0)
    : mix(u_c1, u_c2, (lum - 0.5) * 2.0);
  if (abs(u_p2) > 0.01) {
    pal = clamp(hueRotate(pal, u_phase * u_p2), 0.0, 1.0);
  }
  vec3 outRgb = mix(samp.rgb, pal, u_p0);
  return vec4(clamp(outRgb, 0.0, 1.0), samp.a);
}`,
    },
    {
        type: 'cameraShakePro',
        name: 'Camera Shake & Shutter Blur',
        category: 'time',
        period: 8,
        params: [
            { key: 'motionScale', label: 'Amplitude du balayage', min: 0, max: 2, step: 0.02, value: 0.55 },
            { key: 'speedScale', label: 'Vitesse', min: 0.2, max: 4, step: 0.05, value: 1.0 },
            { key: 'rollAmp', label: 'Rotation (°)', min: 0, max: 8, step: 0.1, value: 1.5 },
            { key: 'shutterBlur', label: 'Flou de mouvement', min: 0, max: 1, step: 0.02, value: 0.45 },
            { key: 'autoZoom', label: 'Échelle', min: 1.0, max: 1.35, step: 0.005, value: 1.08 },
            { key: 'audioReact', label: 'Réactivité Audio', min: 0, max: 1.5, step: 0.02, value: 0.25 },
        ],
        glsl: `
vec2 shakeOffsetAt(float ph, float spd, float amp) {
  float w = ph * max(1.0, floor(spd + 0.5));
  float sx = 0.54 * sin(w + 1.3) + 0.29 * sin(2.0 * w + 2.7) + 0.17 * cos(5.0 * w + 0.4);
  float sy = 0.52 * cos(w + 0.8) + 0.31 * sin(3.0 * w + 1.9) + 0.17 * sin(7.0 * w + 3.2);
  return vec2(sx, sy) * 0.038 * amp;
}
float shakeRollAt(float ph, float spd, float rollDeg, float amp) {
  float w = ph * max(1.0, floor(spd + 0.5));
  float sr = 0.62 * sin(w + 2.1) + 0.38 * cos(2.0 * w + 0.5);
  return sr * rollDeg * 0.01745329 * amp;
}
vec4 effect(vec2 uv) {
  float aud = 1.0 + u_p5 * (u_audioBands.y * 1.25 + u_audio * 0.4);
  float amp = u_p0 * aud;
  float dt = 0.045 * u_p3;

  vec2 curOff = shakeOffsetAt(u_phase, u_p1, amp);
  vec2 prevOff = shakeOffsetAt(u_phase - dt, u_p1, amp);
  float curRoll = shakeRollAt(u_phase, u_p1, u_p2, amp);
  float prevRoll = shakeRollAt(u_phase - dt, u_p1, u_p2, amp);

  float zoom = max(1.0, u_p4 + amp * 0.035);
  vec2 p = P(uv);

  // 7-tap directional camera shutter integration between previous & current exposure angle!
  vec4 acc = vec4(0.0);
  const int TAPS = 7;
  for (int i = 0; i < TAPS; i++) {
    float f = u_p3 > 0.01 ? float(i) / float(TAPS - 1) : 1.0;
    vec2 off = mix(prevOff, curOff, f);
    float rl = mix(prevRoll, curRoll, f);
    vec2 tp = (rot(rl) * (p - off)) / zoom;
    vec2 sUv = 1.0 - abs(1.0 - mod(UV(tp), 2.0));
    acc += sharpTex(u_tex, clamp(sUv, 0.001, 0.999));
  }
  return acc / float(TAPS);
}`,
    },
    // =========================================================================
    // v1.8.0 — Warm Analog CRT / VHS / Camcorder, Cinema Diffusion Veil, Eco-Plexus
    //          & Stage / Neon visual creation shaders
    // =========================================================================
    {
        type: 'diffusionVeil',
        name: 'Cinéma · Voile de diffusion & Halation',
        category: 'light',
        alpha: 'light',
        period: 10,
        params: [
            { key: 'grade', label: 'Densité optique', options: ['1/8 Subtil', '1/4 Cinéma', '1/2 Rêveur', '1 Complet'], value: 1 },
            { key: 'threshold', label: 'Seuil hautes lumières', min: 0.08, max: 0.95, step: 0.01, value: 0.42 },
            { key: 'spread', label: 'Étendue du voile', min: 0.15, max: 1.0, step: 0.01, value: 0.78 },
            { key: 'halation', label: 'Halation pellicule chaude', min: 0, max: 2.0, step: 0.02, value: 0.65 },
            { key: 'blackProtect', label: 'Préserver les noirs (diffusion noire)', min: 0, max: 1, step: 0.01, value: 0.68 },
            { key: 'velvet', label: 'Velouté des hautes lumières', min: 0, max: 1, step: 0.01, value: 0.38 },
            { key: 'mistTint', label: 'Teinte du voile de diffusion', color: true, value: '#fff3e2' },
            { key: 'haloTint', label: 'Couleur halation film', color: true, value: '#ff5226' },
        ],
        glow: {
            prefilter: (p) => ({ threshold: p.threshold, knee: 0.36 }),
            spread: (p) => p.spread,
        },
        glsl: `
vec4 effect(vec2 uv) {
  vec4 src = texture(u_tex, uv);
  vec3 base = src.rgb;
  vec3 multiMist = texture(u_blur, uv).rgb;
  int gIdx = int(u_p0 + 0.5);
  float density = gIdx == 0 ? 0.42 : (gIdx == 1 ? 0.82 : (gIdx == 2 ? 1.32 : 1.90));

  // Tight emulsion backscatter ring around crisp specular highlights
  vec2 px = (3.5 / max(vec2(1.0), u_res)) * (u_res.y / 1080.0);
  vec3 ring = 0.25 * (
    texture(u_tex, uv + vec2(px.x, px.y)).rgb +
    texture(u_tex, uv + vec2(-px.x, px.y)).rgb +
    texture(u_tex, uv + vec2(px.x, -px.y)).rgb +
    texture(u_tex, uv + vec2(-px.x, -px.y)).rgb
  );
  float baseLum = luma(base);
  float mistLum = luma(multiMist);
  float edgeScatter = max(0.0, max(luma(ring), mistLum * 0.85) - u_p1 * 0.75);
  float coreSpare = 1.0 - 0.55 * smoothstep(0.68, 0.99, baseLum);

  // Black diffusion filter behavior: pearlescent highlight bloom while keeping darks deep & crisp
  float shadowGuard = mix(1.0, smoothstep(0.015, 0.36, max(baseLum, mistLum * 0.72)), u_p4);
  vec3 creamyMist = mix(vec3(mistLum), multiMist, 0.65) * u_c0 * density * shadowGuard;

  // Creamy film highlight shoulder roll-off (prevents harsh digital clipping)
  vec3 velvetBase = mix(base, 1.0 - exp(-base * 1.18), u_p5 * 0.45 * smoothstep(0.35, 0.95, baseLum));
  vec3 diffused = 1.0 - (1.0 - velvetBase) * exp(-creamyMist * 0.92);

  // Warm red/amber emulsion halation hugging highlight contours
  vec3 filmHalo = u_c1 * (edgeScatter * 0.55 + mistLum * 0.48) * u_p3 * coreSpare;
  vec3 outRgb = diffused + filmHalo * (1.0 - diffused * 0.48);
  return vec4(clamp(outRgb, 0.0, 1.0), src.a);
}`,
    },
    {
        type: 'crtTube',
        name: 'Tube cathodique 90s (moniteur studio)',
        category: 'vintage',
        period: 4,
        params: [
            { key: 'grille', label: 'Grille d’ouverture RVB', min: 0, max: 1, step: 0.01, value: 0.46 },
            { key: 'scanlines', label: 'Faisceau de balayage', min: 0, max: 1, step: 0.01, value: 0.42 },
            { key: 'tvLines', label: 'Définition (Lignes TVL)', min: 220, max: 900, step: 10, value: 540 },
            { key: 'bloom', label: 'Halation phosphore', min: 0, max: 1.5, step: 0.01, value: 0.55 },
            { key: 'warmth', label: 'Point blanc chaud D55', min: -0.5, max: 1, step: 0.01, value: 0.42 },
            { key: 'curve', label: 'Galbe cylindrique', min: 0, max: 0.3, step: 0.005, value: 0.05 },
        ],
        blur: { radius: () => 9, max: () => 9 },
        glsl: `
vec4 effect(vec2 uv) {
  // Cylindrical aperture-grille tube: curved horizontally, almost flat vertically
  vec2 q = uv * 2.0 - 1.0;
  q.x *= 1.0 + u_p5 * (q.y * q.y * 0.55);
  q.y *= 1.0 + u_p5 * (q.x * q.x * 0.14);
  vec2 c = q * 0.5 + 0.5;
  vec2 bezel = smoothstep(vec2(0.0), vec2(0.012), c) * smoothstep(vec2(0.0), vec2(0.012), 1.0 - c);
  float inside = bezel.x * bezel.y;

  // Subtle horizontal analog beam convergence offset at tube corners
  float conv = (0.0008 + 0.0018 * dot(q, q)) * (0.5 + u_p0 * 0.5);
  vec4 sG = sharpTex(u_tex, c);
  float rCh = sharpTex(u_tex, c + vec2(conv, 0.0)).r;
  float bCh = sharpTex(u_tex, c - vec2(conv, 0.0)).b;
  vec3 col = vec3(rCh, sG.g, bCh);

  // Warm broadcast D55 phosphor balance + gentle highlight glow
  vec3 d55 = vec3(1.0 + 0.09 * u_p4, 1.0 + 0.025 * u_p4, 1.0 - 0.10 * u_p4);
  col *= d55;
  vec3 glow = texture(u_blur, c).rgb * d55;

  // Dynamic electron beam width: bright scanlines naturally widen and fill dark gaps
  float lum = luma(col);
  float scanPhase = cos(c.y * u_p2 * 6.2831853);
  float beamWidth = mix(0.35, 0.92, clamp(lum * 1.15, 0.0, 1.0));
  float scanMask = smoothstep(-beamWidth, 0.85, scanPhase);
  col *= mix(1.0, 0.32 + 0.78 * scanMask, u_p1);

  // Continuous vertical RGB Aperture Grille + 2 ultra-faint horizontal damper wires
  float pitch = max(1.0, (u_res.x / max(180.0, u_p2 * 1.35)));
  float gx = fract(gl_FragCoord.x / (pitch * 3.0)) * 3.0;
  vec3 apGrille = vec3(
    0.55 + 0.65 * exp(-pow(min(abs(gx - 0.5), abs(gx - 3.5)) * 2.2, 2.0)),
    0.55 + 0.65 * exp(-pow(abs(gx - 1.5) * 2.2, 2.0)),
    0.55 + 0.65 * exp(-pow(abs(gx - 2.5) * 2.2, 2.0))
  );
  col *= mix(vec3(1.0), apGrille * 1.16, u_p0 * (1.0 - lum * 0.35));
  float damper = 1.0 - u_p0 * 0.14 * (exp(-abs(c.y - 0.31) * 900.0) + exp(-abs(c.y - 0.69) * 900.0));
  col *= damper;

  col = screen(col, clamp(glow * u_p3 * 0.55, 0.0, 1.0));
  col *= 1.0 - 0.10 * dot(q, q);
  return vec4(clamp(col * inside, 0.0, 1.0), sG.a * inside);
}`,
    },
    {
        type: 'crtWarmTube',
        name: 'TV Salon Bombée 80s (Warm Tube)',
        category: 'vintage',
        period: 6,
        params: [
            { key: 'curvature', label: 'Bombé du tube verre', min: 0, max: 0.55, step: 0.005, value: 0.22 },
            { key: 'shadowMask', label: 'Triades masque d’ombre', min: 0, max: 1, step: 0.01, value: 0.44 },
            { key: 'halation', label: 'Chaleur & halo interne', min: 0, max: 1.5, step: 0.01, value: 0.68 },
            { key: 'glassGlare', label: 'Reflet vitre de salon', min: 0, max: 1, step: 0.01, value: 0.30 },
            { key: 'hum', label: 'Ondulation secteur douce', min: 0, max: 0.35, step: 0.005, value: 0.06 },
            { key: 'warmth', label: 'Patine ambrée 80s', min: 0, max: 1, step: 0.01, value: 0.55 },
            // Aberration chromatique RGB (0 = aucune, réglage par défaut) : couleur des triades du
            // masque (à 0, un masque neutre, sans franges rouges, vertes et bleues) et défaut de
            // convergence des canons (rouge et bleu décalés vers les bords du tube).
            { key: 'chroma', label: 'Aberration chromatique', min: 0, max: 1, step: 0.01, value: 0 },
            { key: 'ambientTint', label: 'Lueur lampe de salon', color: true, value: '#ffbe7b' },
        ],
        blur: { radius: () => 14, max: () => 14 },
        glsl: `
vec4 effect(vec2 uv) {
  vec2 q = uv * 2.0 - 1.0;
  float r2 = dot(q, q);
  q *= 1.0 + u_p0 * r2 * 0.48;
  vec2 c = q * 0.5 + 0.5;

  // Rounded 80s television corner mask
  vec2 corner = abs(q);
  float tubeDist = pow(corner.x, 4.5) + pow(corner.y, 4.5);
  float bezel = 1.0 - smoothstep(0.94, 1.04, tubeDist);

  // Warm analog horizontal softness + cozy shadow lift
  vec2 px = vec2(1.4 / max(1.0, u_res.x), 0.0);
  vec4 centerS = sharpTex(u_tex, clamp(c, 0.0, 1.0));
  vec3 softSig = 0.5 * centerS.rgb + 0.25 * sharpTex(u_tex, clamp(c - px, 0.0, 1.0)).rgb + 0.25 * sharpTex(u_tex, clamp(c + px, 0.0, 1.0)).rgb;
  // Gun misconvergence (u_p6, 0 = none): red and blue drift apart towards the tube edges
  vec2 conv = (c - 0.5) * u_p6 * 0.012;
  if (u_p6 > 0.0) {
    softSig.r = mix(softSig.r, sharpTex(u_tex, clamp(c + conv, 0.0, 1.0)).r, 0.85);
    softSig.b = mix(softSig.b, sharpTex(u_tex, clamp(c - conv, 0.0, 1.0)).b, 0.85);
  }

  // Warm 80s phosphor color matrix + lifted amber-chocolate blacks
  vec3 warmLift = mix(softSig, softSig * vec3(1.08, 0.99, 0.86) + vec3(0.032, 0.020, 0.010), u_p5);
  vec3 hal = texture(u_blur, clamp(c, 0.0, 1.0)).rgb * mix(vec3(1.0), u_c0, 0.45);
  vec3 col = screen(warmLift, clamp(hal * u_p2 * 0.58, 0.0, 1.0));

  // Staggered Brick / Delta Shadow-Mask Phosphor Triads + soft 480i scanlines
  // Whole-pixel cells (no rainbow moire); triad colour only with chromatic aberration (u_p6)
  float cellScale = max(1.0, floor(u_res.y / 360.0 + 0.5));
  vec2 mCoord = gl_FragCoord.xy / cellScale;
  float oddCol = mod(floor(mCoord.x / 3.0), 2.0);
  float slotRow = sin((mCoord.y + oddCol * 0.5) * 3.14159265);
  float sub = mod(floor(mCoord.x), 3.0);
  vec3 triad = sub < 0.5 ? vec3(1.25, 0.48, 0.42) : (sub < 1.5 ? vec3(0.45, 1.25, 0.48) : vec3(0.45, 0.50, 1.28));
  triad = mix(vec3(sub < 1.5 ? 0.98 : 0.74), triad, u_p6);
  float slot = 0.72 + 0.28 * slotRow * slotRow;
  col *= mix(vec3(1.0), triad * slot * 1.12, u_p1 * (1.0 - luma(col) * 0.3));

  // Gentle rolling mains hum bar + curved glass corner sheen from a warm living-room lamp
  float humBar = 1.0 + u_p4 * 0.35 * sin(c.y * 6.2831853 - u_phase);
  col *= humBar;
  float glare = exp(-length(q - vec2(-0.58, 0.54)) * 2.6) * 0.22 + smoothstep(0.45, 1.15, r2) * 0.09;
  col += u_c0 * glare * u_p3;
  col *= 1.0 - 0.24 * r2;
  return vec4(clamp(col * bezel, 0.0, 1.0), centerS.a * bezel);
}`,
    },
    {
        type: 'vhsComposite',
        name: 'Magnétoscope VHS / Hi8 (Signal YIQ)',
        category: 'vintage',
        alpha: 'keep',
        period: 8,
        params: [
            { key: 'chromaBleed', label: 'Bavure chroma YIQ', min: 0, max: 0.03, step: 0.0005, value: 0.011 },
            { key: 'lumaSoft', label: 'Douceur & contour bande', min: 0, max: 1, step: 0.01, value: 0.52 },
            { key: 'tapeWarmth', label: 'Chaleur magnétique', min: -0.5, max: 1, step: 0.01, value: 0.48 },
            { key: 'headSwitch', label: 'Commutation têtes (bas)', min: 0, max: 1, step: 0.01, value: 0.42 },
            { key: 'flutter', label: 'Pleurage horizontal', min: 0, max: 0.008, step: 0.0002, value: 0.0016 },
            { key: 'grain', label: 'Souffle analogique doux', min: 0, max: 0.5, step: 0.01, value: 0.14 },
        ],
        glsl: `
vec3 encYIQ(vec3 c) {
  return vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.5959, -0.2746, -0.3213)),
    dot(c, vec3(0.2115, -0.5227, 0.3112))
  );
}
vec3 decYIQ(vec3 yiq) {
  return vec3(
    yiq.x + 0.9563 * yiq.y + 0.6210 * yiq.z,
    yiq.x - 0.2721 * yiq.y - 0.6474 * yiq.z,
    yiq.x - 1.1070 * yiq.y + 1.7046 * yiq.z
  );
}
vec4 effect(vec2 uv) {
  float nFrames = max(1.0, floor(u_loop * 25.0 + 0.5));
  float f = mod(floor(u_time / u_loop * nFrames), nFrames);
  float scanLine = floor(uv.y * 480.0);

  // Subtle time-base corrector horizontal tape flutter + bottom head-switching seam
  float waveJitter = sin(uv.y * 22.0 + u_phase * 2.0) * u_p4 * 0.45 + (ihash(vec2(scanLine, f), 19.0) - 0.5) * u_p4;
  float switchZone = smoothstep(0.028, 0.002, uv.y) * u_p3;
  float switchShift = switchZone * (0.018 * sin(uv.y * 280.0 + f) + 0.012);
  vec2 q = clamp(vec2(uv.x + waveJitter + switchShift, uv.y), 0.001, 0.999);

  // Luma channel ( ~3 MHz bandwidth ) with classic VCR sharpness ringing edge
  float lSpan = (0.0012 + 0.0032 * u_p1);
  float yC = encYIQ(texture(u_tex, q).rgb).x;
  float yL = encYIQ(texture(u_tex, clamp(q - vec2(lSpan, 0.0), 0.0, 1.0)).rgb).x;
  float yR = encYIQ(texture(u_tex, clamp(q + vec2(lSpan, 0.0), 0.0, 1.0)).rgb).x;
  float ySoft = 0.5 * yC + 0.25 * (yL + yR);
  float ringing = (yC - yR) * 0.28 * u_p1;
  float Y = mix(yC, ySoft + ringing, u_p1);

  // Chroma I/Q channel (~400 kHz color-under bandwidth + 1H PAL/NTSC delay line comb)
  vec2 iq = vec2(0.0);
  float lineH = 1.0 / 480.0;
  for (int i = -3; i <= 3; i++) {
    float shiftX = (float(i) + 0.35) * (u_p0 * 0.45);
    vec3 s0 = texture(u_tex, clamp(q + vec2(shiftX, 0.0), 0.0, 1.0)).rgb;
    vec3 s1 = texture(u_tex, clamp(q + vec2(shiftX, -lineH), 0.0, 1.0)).rgb;
    iq += encYIQ(0.65 * s0 + 0.35 * s1).yz;
  }
  iq /= 7.0;

  // Warm magnetic tape color phase rotation & cozy black pedestal (7.5 IRE setup)
  float phaseShift = u_p2 * 0.16;
  vec2 warmIQ = rot(phaseShift) * iq * (1.0 + 0.12 * u_p2) + vec2(0.022 * u_p2, -0.008 * u_p2);
  vec3 col = decYIQ(vec3(Y * 0.93 + 0.032 * max(0.0, u_p2), warmIQ));

  // Analog FM tape hiss (soft horizontal luma grain, not harsh digital blocks)
  vec2 hissCell = vec2(floor(gl_FragCoord.x / max(2.0, u_res.x / 360.0)), scanLine);
  float hiss = (ihash(hissCell, f * 3.0 + 1.0) + ihash(hissCell + vec2(1.0, 0.0), f * 3.0 + 2.0)) * 0.5 - 0.5;
  col += hiss * u_p5 * 0.18 + switchZone * 0.16 * (0.5 + hiss);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
    },
    {
        type: 'camcorder90s',
        name: 'Caméscope Handycam CCD 90s',
        category: 'vintage',
        period: 8,
        params: [
            { key: 'ccdSmear', label: 'Smear vertical capteur CCD', min: 0, max: 1.5, step: 0.01, value: 0.55 },
            { key: 'smearThresh', label: 'Seuil hautes lumières CCD', min: 0.4, max: 0.98, step: 0.01, value: 0.76 },
            { key: 'diffusion', label: 'Diffusion optique zoom', min: 0, max: 1.2, step: 0.01, value: 0.42 },
            { key: 'edgeFringe', label: 'Frange chromatique zoom', min: 0, max: 0.015, step: 0.0005, value: 0.004 },
            { key: 'warmth', label: 'Balance auto chaude 90s', min: -0.5, max: 1, step: 0.01, value: 0.38 },
            { key: 'interlace', label: 'Peigne entrelacé doux', min: 0, max: 1, step: 0.01, value: 0.22 },
            { key: 'smearTint', label: 'Teinte du smear CCD', color: true, value: '#ffd4f2' },
        ],
        blur: { radius: () => 12, max: () => 12 },
        glsl: `
vec4 effect(vec2 uv) {
  // Subtle camcorder zoom lens lateral chromatic fringe near frame edges
  vec2 centered = uv - 0.5;
  float edgeAmt = u_p3 * length(centered) * 1.8;
  float fieldSign = mod(floor(uv.y * 480.0), 2.0) < 0.5 ? -1.0 : 1.0;
  float combShift = fieldSign * u_p5 * 0.0012 * (0.4 + 0.6 * sin(u_phase));
  vec2 baseUv = clamp(uv + vec2(combShift, 0.0), 0.001, 0.999);

  float r = sharpTex(u_tex, clamp(baseUv + centered * edgeAmt, 0.0, 1.0)).r;
  vec4 gSample = sharpTex(u_tex, baseUv);
  float b = sharpTex(u_tex, clamp(baseUv - centered * edgeAmt, 0.0, 1.0)).b;
  vec3 col = vec3(r, gSample.g, b);

  // Iconic 90s CCD vertical charge-transfer highlight smear column (12-tap vertical integration)
  float smearAcc = 0.0;
  for (int i = 0; i < 12; i++) {
    float sampleY = (float(i) + 0.5) / 12.0;
    vec3 vCol = texture(u_blur, vec2(baseUv.x, sampleY)).rgb;
    float br = max(vCol.r, max(vCol.g, vCol.b));
    float over = max(0.0, br - u_p1) / max(0.04, 1.0 - u_p1);
    float distWeight = 0.45 + 0.55 * exp(-abs(baseUv.y - sampleY) * 2.4);
    smearAcc += over * over * distWeight;
  }
  vec3 ccdStreak = u_c0 * (smearAcc / 5.0) * u_p0;

  // Warm 90s CCD auto-white-balance & soft camcorder optical bloom
  vec3 warmBal = vec3(1.0 + 0.085 * u_p4, 1.0 + 0.02 * u_p4, 1.0 - 0.095 * u_p4);
  col *= warmBal;
  vec3 optMist = texture(u_blur, baseUv).rgb * warmBal * u_p2 * 0.42;
  col = screen(col, clamp(optMist + ccdStreak, 0.0, 1.0));
  return vec4(clamp(col, 0.0, 1.0), gSample.a);
}`,
    },
    {
        type: 'constellationPlexus',
        name: 'Constellations & Bokeh Eco-GPU',
        category: 'particles',
        alpha: 'light',
        period: 16,
        params: [
            { key: 'quality', label: 'Budget GPU', options: ['Éco (PC modeste · 60 fps)', 'Standard', 'Haute (Multi-plans)'], value: 1 },
            { key: 'style', label: 'Mode', options: ['Constellations (Plexus)', 'Poussières Bokeh Chaudes', 'Hybride Plexus + Bokeh'], value: 2 },
            { key: 'density', label: 'Densité', min: 0.3, max: 2.4, step: 0.05, value: 1.0 },
            { key: 'linkDist', label: 'Portée des constellations', min: 0.25, max: 1.35, step: 0.02, value: 0.85 },
            { key: 'size', label: 'Taille des étoiles & bokeh', min: 0.3, max: 2.5, step: 0.05, value: 1.0 },
            { key: 'drift', label: 'Dérive organique', min: 0, max: 2.0, step: 0.05, value: 0.75 },
            { key: 'c0', label: 'Couleur dorée / primaire', color: true, value: '#ffd89b' },
            { key: 'c1', label: 'Couleur stellaire / secondaire', color: true, value: '#bdabe8' },
        ],
        glsl: `
vec2 plexusNode(vec2 cell, float planeSeed, float phase, float drift) {
  float h1 = hash(cell + planeSeed);
  float h2 = hash(cell + planeSeed + 37.9);
  float ang = h1 * 6.2831853 + phase * (h2 > 0.5 ? 1.0 : -1.0);
  vec2 orbit = vec2(cos(ang), sin(ang)) * (0.28 * clamp(drift, 0.0, 1.35));
  return cell + 0.5 + (vec2(h1, h2) - 0.5) * 0.42 + orbit;
}
float segDistPlexus(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}
vec4 effect(vec2 uv) {
  vec4 base = texture(u_tex, uv);
  vec2 p = P(uv);
  int qMode = int(u_p0 + 0.5);
  int style = int(u_p1 + 0.5);
  int maxPlanes = qMode == 0 ? 1 : (qMode == 1 ? 2 : 3);
  float audioLift = 1.0 + u_audioBands.y * 0.32 + u_audio * 0.22;

  vec3 lightAcc = vec3(0.0);
  for (int pl = 0; pl < 3; pl++) {
    if (pl >= maxPlanes) break;
    float fpl = float(pl);
    float depth = 0.65 + fpl * 0.48;
    float scale = (4.8 * u_p2) * depth;
    vec2 pan = vec2(cos(u_phase * 0.5 + fpl * 1.9), sin(u_phase * 0.5 + fpl * 2.7)) * (0.22 * u_p5 / depth);
    vec2 q = (p + pan) * scale;

    // O(1) 2x2 Quadrant Neighborhood: evaluates only 4 nodes & 6 links per plane!
    vec2 baseCell = floor(q - 0.5);
    float seed = fpl * 53.7 + 11.3;
    vec2 n0 = plexusNode(baseCell + vec2(0.0, 0.0), seed, u_phase, u_p5);
    vec2 n1 = plexusNode(baseCell + vec2(1.0, 0.0), seed, u_phase, u_p5);
    vec2 n2 = plexusNode(baseCell + vec2(0.0, 1.0), seed, u_phase, u_p5);
    vec2 n3 = plexusNode(baseCell + vec2(1.0, 1.0), seed, u_phase, u_p5);
    vec2 nodes[4] = vec2[4](n0, n1, n2, n3);

    float planeColMix = fract(fpl * 0.37 + 0.15);
    vec3 pCol = mix(u_c0, u_c1, planeColMix);

    // Constellation filaments (Plexus)
    if (style == 0 || style == 2) {
      float maxLink = u_p3 * 1.25;
      float lineW = 0.016 * u_p4 * sqrt(depth);
      float linkGlow = 0.0;
      for (int i = 0; i < 4; i++) {
        for (int j = i + 1; j < 4; j++) {
          float pairD = distance(nodes[i], nodes[j]);
          if (pairD < maxLink) {
            float fade = 1.0 - smoothstep(maxLink * 0.45, maxLink, pairD);
            float sd = segDistPlexus(q, nodes[i], nodes[j]);
            linkGlow += (1.0 - smoothstep(lineW * 0.25, lineW * 1.6, sd)) * fade;
          }
        }
      }
      lightAcc += mix(u_c1, u_c0, 0.45) * linkGlow * (0.62 / depth) * audioLift;
    }

    // Star cores & Warm Out-of-Focus Bokeh Dust
    for (int i = 0; i < 4; i++) {
      float d = distance(q, nodes[i]);
      float h = hash(baseCell + vec2(float(i & 1), float(i >> 1)) + seed);
      float twinkle = 0.65 + 0.35 * sin(u_phase * 2.0 + h * 12.566);
      if (style == 0 || style == 2) {
        float starR = 0.045 * u_p4;
        float core = exp(-d * d / max(1e-5, starR * starR * 0.45)) * twinkle;
        lightAcc += mix(pCol, vec3(1.0), 0.35) * core * (0.95 / depth) * audioLift;
      }
      if (style == 1 || style == 2) {
        float bokehR = (0.14 + 0.18 * h) * u_p4;
        float disc = 1.0 - smoothstep(bokehR * 0.72, bokehR, d);
        float rim = smoothstep(bokehR * 0.52, bokehR * 0.88, d) * disc;
        float warmDust = (disc * 0.34 + rim * 0.52) * twinkle * step(0.28, h);
        lightAcc += mix(u_c0, u_c1, fract(h * 2.3)) * warmDust * (0.85 / depth) * audioLift;
      }
    }
  }

  return vec4(screen(base.rgb, clamp(lightAcc, 0.0, 1.0)), base.a);
}`,
    },
    {
        type: 'pixelSort',
        name: 'Néon · Tri de pixels au seuil',
        category: 'distort',
        period: 8,
        params: [
            { key: 'direction', label: 'Axe de tri', options: ['Vertical ↓', 'Vertical ↑', 'Horizontal →', 'Diagonal ↘', 'Radial'], value: 0 },
            { key: 'low', label: 'Seuil bas', min: 0, max: 0.95, step: 0.01, value: 0.24 },
            { key: 'high', label: 'Seuil haut', min: 0.05, max: 1.0, step: 0.01, value: 0.88 },
            { key: 'span', label: 'Longueur du tri', min: 0.01, max: 0.55, step: 0.005, value: 0.18 },
            { key: 'metric', label: 'Critère de tri', options: ['Luminance', 'Saturation', 'Chaleur (Rouge/Or)'], value: 0 },
            { key: 'animate', label: 'Respiration sur le cycle', min: 0, max: 1, step: 0.01, value: 0.25 },
        ],
        glsl: `
float sortKey(vec3 c, int m) {
  if (m == 1) return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  if (m == 2) return dot(c, vec3(0.55, 0.35, 0.10));
  return luma(c);
}
vec4 effect(vec2 uv) {
  int dirMode = int(u_p0 + 0.5);
  int mMode = int(u_p4 + 0.5);
  float lo = min(u_p1, u_p2 - 0.02);
  float hi = max(u_p2, lo + 0.02);
  float maxSpan = u_p3 * mix(1.0, 0.65 + 0.35 * sin(u_phase), u_p5);

  vec2 axis = vec2(0.0, -1.0);
  if (dirMode == 1) axis = vec2(0.0, 1.0);
  else if (dirMode == 2) axis = vec2(1.0 / max(aspect(), 1e-3), 0.0);
  else if (dirMode == 3) axis = normalize(vec2(1.0 / max(aspect(), 1e-3), -1.0));
  else if (dirMode == 4) {
    vec2 rp = P(uv);
    float rl = length(rp);
    axis = rl > 1e-4 ? (rp / rl) / vec2(aspect(), 1.0) : vec2(0.0, 1.0);
  }

  vec4 centerCol = sharpTex(u_tex, uv);
  float centerK = sortKey(centerCol.rgb, mMode);
  if (centerK < lo || centerK > hi || maxSpan < 0.002) return centerCol;

  // Find contiguous thresholded interval [-bSteps .. +fSteps] (16 fast taps total)
  const int HALF_STEPS = 8;
  vec2 stepUv = axis * (maxSpan / float(HALF_STEPS * 2));
  int bSteps = 0;
  for (int i = 1; i <= HALF_STEPS; i++) {
    vec2 suv = clamp(uv - stepUv * float(i), 0.001, 0.999);
    float k = sortKey(texture(u_tex, suv).rgb, mMode);
    if (k < lo || k > hi) break;
    bSteps = i;
  }
  int fSteps = 0;
  for (int i = 1; i <= HALF_STEPS; i++) {
    vec2 suv = clamp(uv + stepUv * float(i), 0.001, 0.999);
    float k = sortKey(texture(u_tex, suv).rgb, mMode);
    if (k < lo || k > hi) break;
    fSteps = i;
  }
  int totalLen = bSteps + fSteps;
  if (totalLen < 1) return centerCol;

  // Normalized rank position of current pixel inside its thresholded span [0..1]
  float targetRank = float(bSteps) / float(totalLen);
  float targetVal = mix(lo, hi, targetRank);

  // Pick the sample inside the span whose key matches the sorted rank best
  vec4 bestSample = centerCol;
  float bestDiff = abs(centerK - targetVal);
  for (int i = -HALF_STEPS; i <= HALF_STEPS; i++) {
    if (i < -bSteps || i > fSteps || i == 0) continue;
    vec2 suv = clamp(uv + stepUv * float(i), 0.001, 0.999);
    vec4 cand = sharpTex(u_tex, suv);
    float diff = abs(sortKey(cand.rgb, mMode) - targetVal);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSample = cand;
    }
  }
  return bestSample;
}`,
    },
    {
        type: 'heatHaze',
        name: 'Scène · Ondulation visqueuse & Brume de chaleur',
        category: 'distort',
        period: 8,
        params: [
            { key: 'mode', label: 'Caractère', options: ['Heat Haze (Mirage chaud)', 'Fluide visqueux', 'Verre soufflé & Eau calme'], value: 0 },
            { key: 'amount', label: 'Réfraction', min: 0, max: 0.12, step: 0.001, value: 0.024 },
            { key: 'scale', label: 'Échelle des ondes', min: 0.5, max: 12, step: 0.1, value: 3.8 },
            { key: 'speed', label: 'Cycles par boucle', min: 1, max: 8, step: 1, value: 2 },
            { key: 'dispersion', label: 'Iridescence thermique', min: 0, max: 1, step: 0.01, value: 0.26 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  int m = int(u_p0 + 0.5);
  float ph = u_phase * max(1.0, floor(u_p3 + 0.5));
  vec2 cyc = vec2(cos(ph), sin(ph));

  vec2 disp;
  if (m == 0) {
    // Rising thermal heat-haze shimmer (anisotropic vertical convection)
    vec2 q = vec2(p.x * u_p2 * 1.35, p.y * u_p2 * 2.4 - (ph / 6.2831853) * 2.0);
    float n1 = vnoise(q + cyc * 0.45) - 0.5;
    float n2 = vnoise(q * 2.1 + vec2(4.7, 1.9) - cyc * 0.65) - 0.5;
    disp = vec2(n1 * 0.85 + n2 * 0.45, (n2 - n1) * 0.42) * u_p1;
  } else if (m == 1) {
    // Viscous ripple: large-lobe organic distortion
    vec2 q = p * u_p2;
    vec2 w = vec2(vnoise(q + cyc * 0.9), vnoise(q + vec2(7.3, 2.8) - cyc * 0.9));
    disp = (vec2(vnoise(q + 2.2 * w + 1.4), vnoise(q + 2.2 * w + 8.6)) - 0.5) * u_p1 * 2.1;
  } else {
    // Calm blown glass / water caustics refraction
    vec2 q = p * u_p2;
    disp = vec2(
      sin(q.y * 3.14159 + ph) * 0.6 + cos((q.x + q.y) * 2.4 - ph) * 0.4,
      cos(q.x * 3.14159 - ph) * 0.6 + sin((q.x - q.y) * 2.4 + ph) * 0.4
    ) * u_p1 * 0.65;
  }

  vec2 mirR = 1.0 - abs(1.0 - mod(UV(p + disp * (1.0 + u_p4 * 0.45)), 2.0));
  vec2 mirG = 1.0 - abs(1.0 - mod(UV(p + disp), 2.0));
  vec2 mirB = 1.0 - abs(1.0 - mod(UV(p + disp * (1.0 - u_p4 * 0.45)), 2.0));
  vec4 r = sharpTex(u_tex, mirR);
  vec4 g = sharpTex(u_tex, mirG);
  vec4 b = sharpTex(u_tex, mirB);
  return vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`,
    },
    {
        type: 'brokenGlass',
        name: 'Néon · Fragments & Prisme cassé',
        category: 'distort',
        period: 12,
        params: [
            { key: 'shards', label: 'Nombre d’éclats', min: 3, max: 36, step: 1, value: 11 },
            { key: 'refract', label: 'Décalage réfractif', min: 0, max: 0.35, step: 0.005, value: 0.085 },
            { key: 'tilt', label: 'Rotation des facettes (°)', min: 0, max: 60, step: 1, value: 14 },
            { key: 'prism', label: 'Dispersion prismatique', min: 0, max: 1, step: 0.01, value: 0.42 },
            { key: 'bevel', label: 'Éclat des arêtes', min: 0, max: 1, step: 0.01, value: 0.32 },
            { key: 'drift', label: 'Flottement lent', min: 0, max: 1, step: 0.01, value: 0.28 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  vec2 p = P(uv);
  float scale = sqrt(max(3.0, u_p0));
  vec2 g = p * scale;
  vec2 ip = floor(g);

  float d1 = 1e9;
  float d2 = 1e9;
  vec2 bestSeed = vec2(0.0);
  vec2 bestCell = ip;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(float(x), float(y));
      vec2 rnd = vec2(hash(c + 3.1), hash(c + 29.7));
      float a = rnd.x * 6.2831853 + u_phase;
      vec2 pt = c + 0.5 + (rnd - 0.5) * 0.65 * (1.0 - u_p5 * 0.3) + 0.22 * u_p5 * vec2(cos(a), sin(a));
      float d = length(g - pt);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestSeed = pt / scale;
        bestCell = c;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }

  float hA = hash(bestCell + 71.3) - 0.5;
  float hB = hash(bestCell + 113.9) - 0.5;
  float shardAng = radians(u_p2) * hA * 2.0;
  vec2 shardShift = vec2(hA, hB) * u_p1 * 2.0;
  vec2 localP = bestSeed + rot(shardAng) * (p - bestSeed) + shardShift;

  vec2 dispDir = normalize(vec2(hA, hB) + 1e-4) * u_p1 * u_p3 * 0.35;
  vec2 uvR = 1.0 - abs(1.0 - mod(UV(localP + dispDir), 2.0));
  vec2 uvG = 1.0 - abs(1.0 - mod(UV(localP), 2.0));
  vec2 uvB = 1.0 - abs(1.0 - mod(UV(localP - dispDir), 2.0));

  vec4 cR = sharpTex(u_tex, uvR);
  vec4 cG = sharpTex(u_tex, uvG);
  vec4 cB = sharpTex(u_tex, uvB);

  float edgeDist = d2 - d1;
  float bevelGlow = exp(-edgeDist * 26.0) * u_p4 * (0.55 + 0.45 * abs(hA * 2.0));
  vec3 shardCol = vec3(cR.r, cG.g, cB.b) + vec3(1.0, 0.96, 0.90) * bevelGlow;
  return vec4(clamp(shardCol, 0.0, 1.0), max(cG.a, max(cR.a, cB.a)));
}`,
    },
    {
        type: 'tileTimeOffset',
        name: 'Scène · Grille décalée & Copies en écho',
        category: 'distort',
        period: 8,
        feedback: true,
        perFrame: { timeSkew: 'decay' },
        params: [
            { key: 'grid', label: 'Division de grille', min: 2, max: 8, step: 1, value: 3 },
            { key: 'layout', label: 'Disposition', options: ['Grille régulière', 'Quinconces (Briques)', 'Copies concentriques'], value: 0 },
            { key: 'timeSkew', label: 'Décalage temporel / Écho', min: 0, max: 0.95, step: 0.01, value: 0.68 },
            { key: 'zoomSkew', label: 'Variation de zoom', min: 0, max: 0.6, step: 0.01, value: 0.16 },
            { key: 'gap', label: 'Filet de cadre', min: 0, max: 0.08, step: 0.002, value: 0.008 },
            { key: 'wave', label: 'Onde entre les cases', min: 0, max: 1, step: 0.01, value: 0.45 },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  int lay = int(u_p1 + 0.5);
  float n = max(2.0, floor(u_p0 + 0.5));

  if (lay == 2) {
    // Echo copies: concentric nested copies with staggered phase & feedback
    vec2 p = P(uv);
    float boxD = max(abs(p.x) / max(0.5 * aspect(), 1e-3), abs(p.y) / 0.5);
    float ring = floor((1.0 - clamp(boxD, 0.0, 0.999)) * n);
    float scale = pow(1.0 - u_p3 * 0.45, ring);
    float spin = ring * u_p5 * 0.18 * sin(u_phase);
    vec2 subUv = 1.0 - abs(1.0 - mod(UV(rot(spin) * (p / max(scale, 0.15))), 2.0));
    vec4 live = sharpTex(u_tex, subUv);
    vec4 echo = texture(u_prev, subUv);
    float echoMix = clamp(u_p2 * (ring / max(1.0, n - 1.0)), 0.0, 0.94);
    return mix(live, echo, echoMix);
  }

  vec2 gUv = uv * n;
  if (lay == 1 && mod(floor(gUv.y), 2.0) > 0.5) {
    gUv.x += 0.5;
  }
  vec2 cell = floor(gUv);
  vec2 local = fract(gUv);

  float cellPhase = (cell.x + cell.y * 1.37) / max(1.0, n * 1.8);
  float zoom = 1.0 + u_p3 * (0.5 + 0.5 * sin(u_phase + cellPhase * 6.2831853 * (0.4 + u_p5)));
  vec2 tileUv = clamp((local - 0.5) / zoom + 0.5, 0.001, 0.999);

  vec4 cur = sharpTex(u_tex, tileUv);
  vec4 past = texture(u_prev, uv);
  // Each tile has its own temporal persistence weight so tiles update in staggered waves!
  float tileEcho = clamp(u_p2 * (0.35 + 0.65 * fract(cellPhase * 1.7 + 0.25)), 0.0, 0.95);
  vec4 mixed = mix(cur, past, tileEcho);

  vec2 bDist = min(local, 1.0 - local);
  float border = smoothstep(u_p4, u_p4 + 0.008, min(bDist.x, bDist.y));
  return vec4(mixed.rgb * mix(1.0, border, step(0.0005, u_p4)), mixed.a);
}`,
    },
    {
        type: 'liquidChrome',
        name: 'Scène · Chrome liquide poli',
        category: 'texture',
        alpha: 'keep',
        period: 12,
        params: [
            { key: 'finish', label: 'Alliage métallique', options: ['Chrome liquide', 'Argent poli', 'Or chaud 24K', 'Bronze patiné', 'Cuivre rosé'], value: 0 },
            { key: 'smoothness', label: 'Galbe du métal (px)', min: 1, max: 45, step: 0.5, value: 10 },
            { key: 'relief', label: 'Profondeur du relief', min: 0.2, max: 5, step: 0.05, value: 2.1 },
            { key: 'specular', label: 'Éclat spéculaire', min: 0, max: 2, step: 0.02, value: 1.15 },
            { key: 'lightSpin', label: 'Mouvement des reflets', min: 0, max: 1, step: 0.01, value: 0.45 },
            { key: 'blendOrig', label: 'Teinte d’origine', min: 0, max: 1, step: 0.01, value: 0.14 },
            { key: 'tint', label: 'Reflet studio chaud', color: true, value: '#fff0d8' },
        ],
        blur: { radius: (p) => p.smoothness, max: (p) => p.smoothness },
        glsl: `
vec3 metalAlbedo(int fin) {
  if (fin == 1) return vec3(0.95, 0.96, 0.98); // Polished Silver
  if (fin == 2) return vec3(1.00, 0.78, 0.34); // Warm 24K Gold
  if (fin == 3) return vec3(0.76, 0.50, 0.28); // Patinated Bronze
  if (fin == 4) return vec3(0.96, 0.64, 0.56); // Rose Copper
  return vec3(0.88, 0.91, 0.96);               // Liquid Chrome
}
vec4 effect(vec2 uv) {
  vec4 orig = texture(u_tex, uv);
  vec2 px = (3.2 / max(vec2(1.0), u_res)) * (u_res.y / 1080.0);
  float hL = luma(texture(u_blur, uv - vec2(px.x, 0.0)).rgb);
  float hR = luma(texture(u_blur, uv + vec2(px.x, 0.0)).rgb);
  float hD = luma(texture(u_blur, uv - vec2(0.0, px.y)).rgb);
  float hU = luma(texture(u_blur, uv + vec2(0.0, px.y)).rgb);

  vec3 N = normalize(vec3((hL - hR) * u_p2 * 6.0, (hD - hU) * u_p2 * 6.0, 1.0));
  vec3 V = normalize(vec3(-P(uv) * 0.55, 1.0));
  vec3 R = reflect(-V, N);

  // Studio softbox horizon & multi-band environment reflection (MatCap style)
  float sw = u_p4 * u_phase;
  vec2 envDir = rot(sw) * R.xy;
  float studioBands = 0.5 + 0.5 * sin(envDir.y * 5.2 + cos(envDir.x * 3.6) * 1.4);
  float horizon = exp(-abs(envDir.y + 0.12 * sin(sw)) * 6.5);
  float rim = pow(1.0 - max(0.0, dot(N, V)), 2.6);

  vec3 L1 = normalize(vec3(0.55 * cos(sw + 0.8), 0.62, 0.75));
  vec3 L2 = normalize(vec3(-0.60, -0.45 * sin(sw + 1.7), 0.68));
  float spec1 = pow(max(0.0, dot(reflect(-L1, N), V)), 28.0);
  float spec2 = pow(max(0.0, dot(reflect(-L2, N), V)), 14.0);

  int fin = int(u_p0 + 0.5);
  vec3 metalTint = metalAlbedo(fin);
  vec3 envCol = mix(metalTint * 0.14, metalTint * u_c0, clamp(studioBands * 0.72 + horizon * 0.65 + rim * 0.45, 0.0, 1.0));
  if (fin == 0) {
    // Subtle iridescent chrome horizon tint
    envCol = mix(envCol, envCol * vec3(1.04, 0.98, 1.06) + u_c0 * horizon * 0.22, 0.6);
  }
  vec3 lit = envCol + u_c0 * (spec1 * 0.95 + spec2 * 0.38 * metalTint) * u_p3;
  vec3 finalRgb = mix(lit, lit * mix(vec3(1.0), orig.rgb * 1.45, 0.85), u_p5);
  return vec4(clamp(finalRgb, 0.0, 1.0), orig.a);
}`,
    },
    {
        type: 'warmBulbWall',
        name: 'Scène · Mur d’ampoules chaudes',
        category: 'vintage',
        alpha: 'keep',
        period: 8,
        params: [
            { key: 'pitch', label: 'Taille des ampoules (px)', min: 6, max: 80, step: 1, value: 20 },
            { key: 'stagger', label: 'Disposition', options: ['Matrice droite', 'Quinconces (Nid d’abeille)'], value: 1 },
            { key: 'glow', label: 'Halo tungstène', min: 0, max: 2, step: 0.02, value: 0.88 },
            { key: 'filament', label: 'Cœur incandescent', min: 0, max: 1.5, step: 0.02, value: 0.78 },
            { key: 'unlit', label: 'Reflet verre éteint', min: 0, max: 0.5, step: 0.01, value: 0.10 },
            { key: 'warmColor', label: 'Lueur ambrée', color: true, value: '#ff9436' },
            { key: 'hotColor', label: 'Cœur filament', color: true, value: '#fff6de' },
        ],
        glsl: `
vec4 effect(vec2 uv) {
  float pitch = max(4.0, u_p0 * (u_res.y / 1080.0));
  vec2 grid = gl_FragCoord.xy / pitch;
  float rowIdx = floor(grid.y);
  if (u_p1 > 0.5 && mod(rowIdx, 2.0) > 0.5) {
    grid.x += 0.5;
  }
  vec2 cell = floor(grid);
  vec2 local = fract(grid) - 0.5;
  float shiftBack = (u_p1 > 0.5 && mod(rowIdx, 2.0) > 0.5) ? 0.5 : 0.0;
  vec2 centerUv = clamp(((cell + vec2(0.5 - shiftBack, 0.5)) * pitch) / u_res, 0.001, 0.999);

  vec4 samp = texture(u_tex, centerUv);
  // Thermal incandescent response: dim bulbs glow deep warm ember, bright bulbs reach hot golden-white
  float drive = clamp(pow(max(0.0, luma(samp.rgb)), 0.88), 0.0, 1.0);
  float d = length(local);

  // Unlit dark glass bulb housing reflection
  float glassRim = smoothstep(0.46, 0.36, d) * (0.35 + 0.65 * smoothstep(0.18, 0.42, d));
  vec3 housing = vec3(0.10, 0.075, 0.06) * glassRim * u_p4 * 3.0;

  // Warm tungsten filament + amber bloom
  float bulbRadius = mix(0.12, 0.44, drive);
  float bulbDisc = 1.0 - smoothstep(bulbRadius * 0.55, bulbRadius * 1.12, d);
  float hotCore = exp(-d * d / max(1e-4, 0.022 * (0.25 + drive))) * drive * u_p3;
  float halo = exp(-d * 4.2) * drive * u_p2 * 0.72;

  vec3 ember = mix(u_c0 * vec3(0.95, 0.45, 0.18), u_c0, smoothstep(0.0, 0.55, drive));
  vec3 bulbCol = mix(ember, samp.rgb * 0.45 + u_c0 * 0.65, 0.35) * (bulbDisc * drive * 1.15 + halo)
               + u_c1 * hotCore;
  return vec4(clamp(housing + bulbCol, 0.0, 1.0), samp.a);
}`,
    },
    {
        type: 'colorPass',
        name: 'Scène · Couleur isolée',
        category: 'color',
        alpha: 'keep',
        period: 12,
        timeless: true,
        params: [
            { key: 'tolerance', label: 'Plage de teinte', min: 0.02, max: 0.5, step: 0.005, value: 0.12 },
            { key: 'feather', label: 'Douceur de transition', min: 0.01, max: 0.4, step: 0.005, value: 0.10 },
            { key: 'satBoost', label: 'Éclat couleur gardée', min: 0.5, max: 2.2, step: 0.02, value: 1.2 },
            { key: 'monoTone', label: 'Patine du noir & blanc', min: 0, max: 1, step: 0.01, value: 0.18 },
            { key: 'minSat', label: 'Seuil saturation min', min: 0, max: 0.5, step: 0.01, value: 0.12 },
            { key: 'targetColor', label: 'Couleur à préserver', color: true, value: '#ef4444' },
            { key: 'monoTint', label: 'Teinte monochrome', color: true, value: '#e8dfd1' },
        ],
        glsl: `
vec3 rgbToHsvPass(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec4 effect(vec2 uv) {
  vec4 s = texture(u_tex, uv);
  vec3 hsvPix = rgbToHsvPass(s.rgb);
  vec3 hsvTgt = rgbToHsvPass(u_c0);

  // Shortest circular hue distance in [0, 0.5]
  float dh = abs(hsvPix.x - hsvTgt.x);
  dh = min(dh, 1.0 - dh);

  float hueMask = 1.0 - smoothstep(u_p0, u_p0 + max(0.005, u_p1), dh);
  float satMask = smoothstep(u_p4 * 0.5, u_p4 + 0.06, hsvPix.y);
  float keep = clamp(hueMask * satMask, 0.0, 1.0);

  float lum = luma(s.rgb);
  vec3 silverBw = mix(vec3(lum), lum * (u_c1 / max(0.2, luma(u_c1))), u_p3);
  vec3 vivid = mix(vec3(lum), s.rgb, u_p2);
  return vec4(clamp(mix(silverBw, vivid, keep), 0.0, 1.0), s.a);
}`,
    },
    ...CREATE_FILM_EFFECTS,
];

// table sans prototype. Un projet ou une archive `.kaonacreate` qui nomme un
// effet `constructor`, `toString` ou `__proto__` ne trouve rien (au lieu d'une fonction d'Object).
export const EFFECT_BY_TYPE = Object.freeze(Object.assign(Object.create(null), Object.fromEntries(EFFECT_TYPES.map((e) => [e.type, e]))));

// Types d'effets renommés. Un projet, un brouillon, une recette personnelle ou un favori enregistré
// avant le renommage porte encore l'ancien type : il est relu sous le nouveau.
// Clé : empreinte de l'ancien type (voir src/render/legacy-id.js).
export const RENAMED_EFFECT_TYPES = Object.freeze({
    '787e092f62a9d376': 'diffusionVeil',
    'c1674d2a9264e05b': 'crtTube',
    'f68490342336f22b': 'pulseSphere',
    '11e8b126cc51e312': 'tunnel3d',
    'ce56c6fa0da7b440': 'vividPalette',
    '15092f0a0536ae81': 'lowRes',
});

/** Le type d'effet actuel pour un type enregistré, ancien ou non. */
export function canonicalEffectType(type) {
    if (typeof type !== 'string' || !type || EFFECT_BY_TYPE[type]) return type;
    const fp = legacyFingerprint(type);
    return Object.prototype.hasOwnProperty.call(RENAMED_EFFECT_TYPES, fp) ? RENAMED_EFFECT_TYPES[fp] : type;
}

/**
 * A feedback effect's settings for a picture standing for `step` sixtieths
 * of a second (`perFrame`): a persistence raised to that power, a motion
 * multiplied by it. At 60 i/s (step 1) they are as set. Until 06/10/2026
 * they applied per picture whatever the rate, so the preview, drawn as fast
 * as the card could (often under 60 i/s in 4K), showed other trails than
 * the export at 60.
 */
export function paramsForStep(def, params, step) {
    if (!def.perFrame || step === 1) return params;
    const out = { ...params };
    for (const [key, how] of Object.entries(def.perFrame)) {
        const v = Number(params?.[key] ?? def.params.find((p) => p.key === key)?.value);
        if (!Number.isFinite(v)) continue;
        out[key] = how === 'decay' ? Math.pow(Math.max(0, v), step) : v * step;
    }
    return out;
}

/** The settings of an effect as the shader gets them: numbers (choices as their index), then colours. */
export function splitParams(def, params) {
    const nums = [];
    const cols = [];
    for (const p of def.params) {
        const v = params?.[p.key] ?? p.value;
        if (p.color) cols.push(v);
        else nums.push(Number(v));
    }
    return { nums, cols };
}

/** A new effect of this type, with its default settings. */
export function newEffect(type, enabled = false) {
    const def = EFFECT_BY_TYPE[type];
    const params = {};
    for (const p of def.params) params[p.key] = p.value;
    return { id: `${type}-${Math.random().toString(36).slice(2, 8)}`, type, enabled, mix: 1, period: def.period, params };
}

/**
 * The period actually used: the one asked for, adjusted so that a whole
 * number of cycles fits in the loop (the export's seam then vanishes).
 */
export function effectivePeriod(period, loop) {
    const p = Math.max(0.05, Number(period) || 1);
    if (!(loop > 0)) return p;
    const cycles = Math.max(1, Math.round(loop / p));
    return loop / cycles;
}
