/**
 * Slider formulas. Every number the Generator puts in a preset comes from this file.
 *
 * There are two halves, and they use the same functions:
 *   1. The MODEL: what each slider does to a tone (toneCurve) or a saturation (satCurve).
 *      The before/after preview runs exactly these functions over the canvas.
 *   2. The MAPPING (mapSliders): solves for the slider values that move the shoot's
 *      measured numbers (p5, p50, p95, contrast, saturation) onto the reference's.
 *
 * The model is a simple stand-in for Lightroom. Lightroom's own engine differs, so a
 * preset gets the shoot closer to the reference. It does not reproduce it exactly.
 *
 * Order, as in Lightroom: Exposure, Contrast, Highlights, Shadows, Whites, Blacks,
 * then Vibrance and Saturation. Luminance is 0..1 on the sRGB-encoded image.
 *
 * Colour comes from two places, solved in Lightroom's order:
 *   - the Color Mixer: hue, saturation and luminance for each of eight colour ranges,
 *     from how each range's average colour differs between the photos;
 *   - Color Grading: a tint for the shadows, midtones and highlights, from how the photos'
 *     average tint differs at each brightness, after the Color Mixer.
 *
 * Not touched: white balance (Temperature) and Tint. See WHITE_BALANCE_NOTE.
 */
import {
  BAND_CENTRE, BANDS, TINT_BINS, ZONES,
  type Band, type BandAdjust, type Cast, type Grade, type MixAdjust, type Profile, type Sliders, type Tint, type Zone,
} from "./types.ts";
import { luma } from "./measure.ts";

export const WHITE_BALANCE_NOTE =
  "White balance and tint are left alone. They belong to each photo: the light changes from frame to frame, " +
  "so one fixed value in a preset would push some photos the wrong way. The colour of the look comes from " +
  "Color Grading instead, which works on top of each photo's own white balance.";

/** Hard limits on each slider, in Lightroom units. Exposure is in stops. */
export const CLAMPS: Sliders = {
  Exposure2012: 2,
  Contrast2012: 50,
  Highlights2012: 80,
  Shadows2012: 80,
  Whites2012: 60,
  Blacks2012: 60,
  Vibrance: 60,
  Saturation: 40,
};

/** Changes smaller than this are measuring noise, so they become 0. */
export const DEAD_ZONE: Sliders = {
  Exposure2012: 0.05,
  Contrast2012: 3,
  Highlights2012: 3,
  Shadows2012: 3,
  Whites2012: 3,
  Blacks2012: 3,
  Vibrance: 3,
  Saturation: 3,
};

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const bell = (x: number, centre: number, width: number) => Math.exp(-(((x - centre) / width) ** 2));

export const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

// The tone model is fitted to Lightroom, one slider at a time, on a phone photo (a fridge
// shot with tones from black to clipped white): Exposure +1, Contrast +50, Highlights -50,
// Shadows +50, Whites +50, Blacks -50, Vibrance +50 and Saturation +50, each compared pixel
// by pixel with the untouched photo. Each slider is taken to act in proportion to its value and
// the same way up as down (only one value of each was tested), so other values are estimates.

/**
 * Exposure: multiplies the light, then rolls off the brights as Lightroom does. In Lightroom
 * +1 lifted the midtones by 0.2, more than one camera stop, and the brights much less.
 * Fitted: the light is multiplied by 2^(stops x EXPOSURE_GAIN), then eased toward white
 * (EXPOSURE_SHOULDER). Matches Lightroom within 0.015 at every tone.
 */
export const EXPOSURE_GAIN = 1.55;
export const EXPOSURE_SHOULDER = 0.975;
export const applyExposure = (v: number, stops: number) => {
  if (!stops) return v;
  const g = 2 ** (stops * EXPOSURE_GAIN), l = toLinear(v);
  return toSrgb(clamp((l * g) / (1 + EXPOSURE_SHOULDER * (g - 1) * l), 0, 1));
};

/** A shift by tone, read off Lightroom at the tones listed: linear in between, flat past the ends. */
const table = (points: [number, number][]) => (v: number) => {
  if (v <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (v <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
};
const TONES = [0.015, 0.082, 0.125, 0.174, 0.229, 0.271, 0.322, 0.379, 0.428, 0.477, 0.522, 0.578, 0.623, 0.675, 0.724, 0.774, 0.825, 0.868, 0.922, 0.996];
const at = (shifts: number[], scale: number) => table(TONES.map((t, i) => [t, shifts[i] * scale]));

/**
 * What each slider at +100 adds at each tone (Lightroom's measured shift at 50, doubled;
 * Highlights and Blacks were measured at -50, so the sign is turned round).
 * Contrast is an S-curve about 0.57: it darkens the darks most at 0.25 and lifts the brights
 * most at 0.78, and leaves black and white alone.
 */
export const SHIFT_AT_100 = {
  contrast: at([-0.009, -0.036, -0.043, -0.049, -0.055, -0.055, -0.053, -0.047, -0.039, -0.029, -0.014, 0.005, 0.018, 0.029, 0.036, 0.039, 0.037, 0.032, 0.021, 0], 2),
  highlights: at([0, -0.004, -0.008, -0.012, -0.016, -0.019, -0.023, -0.028, -0.032, -0.036, -0.045, -0.062, -0.071, -0.078, -0.083, -0.087, -0.09, -0.089, -0.085, -0.043], -2),
  shadows: at([0.029, 0.057, 0.072, 0.072, 0.056, 0.056, 0.046, 0.041, 0.039, 0.035, 0.031, 0.027, 0.024, 0.021, 0.018, 0.013, 0.01, 0.007, 0.003, 0], 2),
  whites: at([0, 0, 0.002, 0.004, 0.007, 0.009, 0.013, 0.018, 0.024, 0.03, 0.036, 0.042, 0.046, 0.051, 0.054, 0.056, 0.059, 0.058, 0.046, 0.004], 2),
  blacks: at([-0.015, -0.062, -0.058, -0.052, -0.048, -0.044, -0.039, -0.035, -0.032, -0.031, -0.027, -0.023, -0.019, -0.016, -0.012, -0.011, -0.008, -0.005, -0.004, -0.003], -2),
};

/** Contrast: Lightroom's S-curve (SHIFT_AT_100.contrast), in proportion to the slider. */
export const applyContrast = (v: number, contrast: number) => clamp(v + (contrast / 100) * SHIFT_AT_100.contrast(v), 0, 1);

/**
 * Highlights, Shadows, Whites, Blacks: each adds its measured shift. They reach much further
 * than their names say: Shadows +50 still lifts 0.6 by 0.024, Highlights -50 already pulls 0.4
 * down by 0.03. STRENGTH is each one's largest shift at +100 and RANGE its shape (0..1), which
 * the mapping uses to see how far a slider moves a given tone.
 */
const peak = (f: (v: number) => number) => Math.max(...TONES.map(f));
export const STRENGTH = {
  highlights: peak(SHIFT_AT_100.highlights),
  shadows: peak(SHIFT_AT_100.shadows),
  whites: peak(SHIFT_AT_100.whites),
  blacks: peak(SHIFT_AT_100.blacks),
};
export const RANGE = {
  highlights: (v: number) => SHIFT_AT_100.highlights(v) / STRENGTH.highlights,
  shadows: (v: number) => SHIFT_AT_100.shadows(v) / STRENGTH.shadows,
  whites: (v: number) => SHIFT_AT_100.whites(v) / STRENGTH.whites,
  blacks: (v: number) => SHIFT_AT_100.blacks(v) / STRENGTH.blacks,
};

/** The full tone model: Exposure, then Contrast, then the four range sliders. */
export function toneCurve(v: number, s: Sliders) {
  let x = applyContrast(applyExposure(v, s.Exposure2012), s.Contrast2012);
  x +=
    STRENGTH.highlights * (s.Highlights2012 / 100) * RANGE.highlights(x) +
    STRENGTH.shadows * (s.Shadows2012 / 100) * RANGE.shadows(x) +
    STRENGTH.whites * (s.Whites2012 / 100) * RANGE.whites(x) +
    STRENGTH.blacks * (s.Blacks2012 / 100) * RANGE.blacks(x);
  return clamp(x, 0, 1);
}

/**
 * Saturation scales every colour by the same factor (Lightroom: +50 gave x1.5, short of clipping,
 * and -50 gave x0.5).
 * Vibrance works differently each way. A colour at saturation s gets vibranceFactor(s, vibrance):
 *  - up: 1 + VIBRANCE_STRENGTH x vibrance x (1 - s). In Lightroom +50 gave about x1.25 to muted
 *    colours and x1.1 at 0.7: about 0.6 of a plain (1 - s) rule.
 *  - down: 1 + vibrance x (VIBRANCE_CUT.all + VIBRANCE_CUT.muted x (1 - s)). Much stronger: in
 *    Lightroom -50 took faint colours (s 0.1) to x0.5 and strong ones (s 0.7) to x0.63.
 */
export const VIBRANCE_STRENGTH = 0.6;
export const VIBRANCE_CUT = { all: 0.61, muted: 0.43 };
export function vibranceFactor(sat: number, vibrance: number) {
  const v = vibrance / 100;
  return v >= 0 ? 1 + VIBRANCE_STRENGTH * v * (1 - sat) : Math.max(0, 1 + v * (VIBRANCE_CUT.all + VIBRANCE_CUT.muted * (1 - sat)));
}
export function satCurve(sat: number, s: Sliders) {
  return clamp(sat * (1 + s.Saturation / 100) * vibranceFactor(sat, s.Vibrance), 0, 1);
}

/**
 * Lightroom's tone sliders change colour strength too. Exposure, Contrast, Whites and Blacks act
 * on R, G and B one by one: in Lightroom Exposure +1 muted colours to x0.78, Contrast +50 lifted
 * them to x1.18, Blacks -50 to x1.16, and the same curve run on each channel gives x0.76, x1.18,
 * x1.17. Highlights and Shadows act on brightness alone (x1.05 and x0.96 in Lightroom), so they
 * move R, G and B together. channelCurve is the part that runs on each channel.
 */
export const channelCurve = (v: number, s: Sliders) => toneCurve(v, { ...s, Highlights2012: 0, Shadows2012: 0 });

/**
 * One pixel through the tone sliders. `part` (channelCurve) runs on each channel, but only for
 * the colour strength it gives: Lightroom kept every hue within half a degree, where running the
 * curve on each channel turns some by 1 to 2. So the pixel keeps its own hue, takes that colour
 * strength, lands its luminance on part(luminance), then Highlights and Shadows scale R, G and B
 * together up to full(luminance) (toneCurve). Its luminance always lands on toneCurve.
 */
export function toneRgb(r: number, g: number, b: number, part: (v: number) => number, full: (v: number) => number): [number, number, number] {
  const y = luma(r, g, b), yf = full(y);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 1e-5 || y < 1e-5) return [yf, yf, yf];
  const c = [part(r), part(g), part(b)];
  const cmax = Math.max(c[0], c[1], c[2]);
  const sat = cmax > 1e-5 ? (cmax - Math.min(c[0], c[1], c[2])) / cmax : 0;
  const unit = hsvToRgb(hsvHue(r, g, b), sat, 1);
  const k = yf / Math.max(1e-5, luma(unit[0], unit[1], unit[2]));
  return [Math.min(1, unit[0] * k), Math.min(1, unit[1] * k), Math.min(1, unit[2] * k)];
}

/** HSV to RGB, all 0..1 except hue in degrees. */
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

/** How much the tone sliders alone scale the colour strength of a colour at this hue, saturation and luminance. */
export function toneSatAt(hue: number, sat: number, lum: number, s: Sliders) {
  const sa = clamp(sat, 0.02, 0.95);
  const unit = hsvToRgb(hue, sa, 1), V = Math.min(1, clamp(lum, 0.02, 0.98) / luma(unit[0], unit[1], unit[2]));
  const [r, g, b] = toneRgb(unit[0] * V, unit[1] * V, unit[2] * V, (v) => channelCurve(v, s), (v) => toneCurve(v, s));
  const max = Math.max(r, g, b);
  return max < 1e-4 ? 1 : (max - Math.min(r, g, b)) / max / sa;
}

/**
 * How much the tone sliders alone scale the shoot's colour strength: colours at its average
 * saturation, in six hues, at its p5, p50 (counted twice) and p95.
 */
export function toneSatFactor(shoot: Profile, s: Sliders) {
  let acc = 0, n = 0;
  for (const [v, w] of [[shoot.p5, 1], [shoot.p50, 2], [shoot.p95, 1]] as const) {
    for (let h = 0; h < 360; h += 60) {
      acc += w * toneSatAt(h, shoot.saturation, v, s);
      n += w;
    }
  }
  return acc / n;
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

// The tone sliders overlap: Contrast moves p5 and p95, and Highlights, Whites, Shadows and Blacks
// can undo it. Solved one at a time they fought: Contrast +50 cancelled by the four range
// sliders, for a shoot that needed almost nothing. So the six are solved together, as the
// smallest set of moves that lands p5, p50, p95 and the spread on the reference.
// TONE_COST is what each slider costs in that solve, per 100 units (Exposure per 2 stops).
// It is in luminance units: a move of 100 costs as much as missing a tone by TONE_COST.
// Whites and Blacks cost more than Highlights and Shadows: Lightroom users reach for those first.
const TONE_COST = 0.02;
const TONE_KEYS = ["Exposure2012", "Contrast2012", "Highlights2012", "Shadows2012", "Whites2012", "Blacks2012"] as const;
const TONE_UNIT: Record<(typeof TONE_KEYS)[number], number> = {
  Exposure2012: 2, Contrast2012: 100, Highlights2012: 100, Shadows2012: 100, Whites2012: 70, Blacks2012: 70,
};

const finish = (key: keyof Sliders, v: number, digits = 0) => {
  const c = clamp(v, -CLAMPS[key], CLAMPS[key]);
  if (Math.abs(c) < DEAD_ZONE[key]) return 0;
  const f = 10 ** digits;
  return Math.round(c * f) / f || 0;
};

const zero = (): Sliders => ({
  Exposure2012: 0, Contrast2012: 0, Highlights2012: 0, Shadows2012: 0,
  Whites2012: 0, Blacks2012: 0, Vibrance: 0, Saturation: 0,
});

/**
 * Works out the eight sliders from the reference and the averaged shoot.
 *
 * 1 and 2. The six tone sliders are solved together, as one small least-squares problem:
 *    land the shoot's p5, p50 and p95 on the reference's and match its spread (the spread grows
 *    with the curve's slope between the shoot's p5 and p95), while each slider costs TONE_COST
 *    per 100 units. So a shoot that already matches keeps every slider near 0, and a gap goes
 *    to the slider that closes it most directly (Exposure for p50, Highlights and Whites at p95,
 *    Shadows and Blacks at p5, Contrast for the spread) instead of two sliders cancelling out.
 * 3. Vibrance and Saturation each take half the change in mean saturation (in ratio terms):
 *    k = sqrt(reference / shoot), Saturation = (k - 1) * 100,
 *    Vibrance = (k - 1) / (VIBRANCE_STRENGTH * (1 - shoot saturation)) * 100 going up, and
 *    (k - 1) / (VIBRANCE_CUT.all + VIBRANCE_CUT.muted * (1 - shoot saturation)) * 100 going down.
 *
 * Every value is clamped (CLAMPS), small values go to 0 (DEAD_ZONE), Exposure keeps two
 * decimals and the rest are whole numbers, as Lightroom shows them.
 */
export function mapSliders(ref: Profile, shoot: Profile): Sliders {
  const s = zero();

  // 1 and 2: the six tone sliders, solved together (see TONE_COST) by damped Gauss-Newton.
  const width = shoot.p95 - shoot.p5;
  const spread = (t: Sliders) =>
    width > 0.01 ? (shoot.contrast * (toneCurve(shoot.p95, t) - toneCurve(shoot.p5, t))) / width : shoot.contrast;
  const residuals = (t: Sliders) => [
    toneCurve(shoot.p5, t) - ref.p5,
    toneCurve(shoot.p50, t) - ref.p50,
    toneCurve(shoot.p95, t) - ref.p95,
    spread(t) - ref.contrast,
    ...TONE_KEYS.map((k) => (TONE_COST * t[k]) / TONE_UNIT[k]),
  ];
  const cost = (t: Sliders) => residuals(t).reduce((a, r) => a + r * r, 0);
  const raw = zero();
  let damping = 1e-3;
  for (let iter = 0; iter < 60; iter++) {
    const r0 = residuals(raw);
    const jac = TONE_KEYS.map((k) => {
      const h = TONE_UNIT[k] * 1e-3;
      const r1 = residuals({ ...raw, [k]: raw[k] + h });
      return r1.map((v, i) => (v - r0[i]) / h);
    });
    const n = TONE_KEYS.length;
    const jtj = jac.map((ci) => jac.map((cj) => ci.reduce((a, v, i) => a + v * cj[i], 0)));
    const jtr = jac.map((ci) => ci.reduce((a, v, i) => a + v * r0[i], 0));
    const before = cost(raw);
    let moved = false;
    for (let tries = 0; tries < 8 && !moved; tries++) {
      const step = solve(jtj.map((row, i) => row.map((v, j) => v + (i === j ? damping * jtj[i][i] + 1e-12 : 0))), jtr.map((v) => -v));
      const next = { ...raw };
      for (let i = 0; i < n; i++) next[TONE_KEYS[i]] = clamp(raw[TONE_KEYS[i]] + step[i], -CLAMPS[TONE_KEYS[i]], CLAMPS[TONE_KEYS[i]]);
      if (cost(next) < before) { Object.assign(raw, next); damping = Math.max(1e-6, damping / 3); moved = true; }
      else damping *= 4;
    }
    if (!moved || before - cost(raw) < 1e-12) break;
  }
  s.Exposure2012 = finish("Exposure2012", raw.Exposure2012, 2);
  s.Contrast2012 = finish("Contrast2012", raw.Contrast2012);
  s.Highlights2012 = finish("Highlights2012", raw.Highlights2012);
  s.Whites2012 = finish("Whites2012", raw.Whites2012);
  s.Shadows2012 = finish("Shadows2012", raw.Shadows2012);
  s.Blacks2012 = finish("Blacks2012", raw.Blacks2012);

  // 3. Vibrance and Saturation.
  // The tone sliders already move colour strength (toneSatFactor), so only the rest is asked of these.
  if (shoot.saturation > 0.02 && ref.saturation > 0) {
    const toned = shoot.saturation * toneSatFactor(shoot, s);
    const k = Math.sqrt(ref.saturation / toned);
    s.Saturation = finish("Saturation", (k - 1) * 100);
    const reach = k >= 1 ? VIBRANCE_STRENGTH * Math.max(0.05, 1 - toned) : VIBRANCE_CUT.all + VIBRANCE_CUT.muted * (1 - toned);
    s.Vibrance = finish("Vibrance", ((k - 1) / reach) * 100);
  }
  return s;
}

/** Where the model says the shoot's numbers land with these sliders. Used by tests and the page. */
export function predict(shoot: Profile, s: Sliders) {
  // Spread scales with the curve's average slope between the darks and the brights.
  const width = shoot.p95 - shoot.p5;
  const slope = width > 0.01 ? (toneCurve(shoot.p95, s) - toneCurve(shoot.p5, s)) / width : 1;
  return {
    contrast: shoot.contrast * slope,
    p5: toneCurve(shoot.p5, s),
    p50: toneCurve(shoot.p50, s),
    p95: toneCurve(shoot.p95, s),
    saturation: satCurve(shoot.saturation * toneSatFactor(shoot, s), s),
  };
}

// ---------------------------------------------------------------------------
// Color Grading
// ---------------------------------------------------------------------------
//
// Colour is measured as a tint: how far a pixel leans away from grey, as a 2D vector.
//   x = R - (G + B) / 2          red (+) against cyan (-)
//   y = (sqrt(3) / 2) * (G - B)  green (+) against blue and magenta (-)
// Its angle is the hue in degrees, as on Lightroom's colour wheels: 0 red, 60 yellow,
// 120 green, 180 cyan, 240 blue, 300 magenta. Its length is how strong the tint is.
//
// Each photo keeps its average tint at ten brightness levels (measure.ts). A grade shows up
// as a shift in those averages: warm highlights move the bright levels toward orange, teal
// shadows move the dark levels toward cyan. The scene shifts them too (a blue sky, green
// grass), which is why the reference should show a similar scene to the shoot.

export const chroma = (r: number, g: number, b: number) => ({ x: r - (g + b) / 2, y: (Math.sqrt(3) / 2) * (g - b) });

// The RGB change that adds tint (x, y) without changing luminance: solves
//   dR - dG/2 - dB/2 = x,  (sqrt(3)/2)(dG - dB) = y,  0.2126 dR + 0.7152 dG + 0.0722 dB = 0.
const TINT_TO_RGB = (() => {
  const k = Math.sqrt(3) / 2;
  const m = [[1, -0.5, -0.5], [0, k, -k], [0.2126, 0.7152, 0.0722]];
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  // Columns of the inverse for right-hand sides (1, 0, 0) and (0, 1, 0), by Cramer's rule.
  const col = (rhs: number[]) => [0, 1, 2].map((i) => det(m.map((row, r) => row.map((v, c) => (c === i ? rhs[r] : v)))) / d);
  return { fromX: col([1, 0, 0]), fromY: col([0, 1, 0]) };
})();
export const tintToRgb = (x: number, y: number) =>
  [0, 1, 2].map((i) => TINT_TO_RGB.fromX[i] * x + TINT_TO_RGB.fromY[i] * y) as [number, number, number];

/**
 * How much each wheel covers a tone. They overlap, as Lightroom's do with Blending at its default 50.
 * Fitted to Lightroom with one wheel at a time on a phone photo: the midtones wheel peaks at 0.5
 * and is half gone by 0.25 and 0.75. The highlights wheel (two tests, Hue 210 Sat 50 and Hue 223
 * Sat 27) rises slowly and late: about a third of its full tint at 0.55, half at 0.65, full by
 * 0.85. The shadows wheel is taken to mirror the highlights wheel.
 */
const lateRise = (t: number) => Math.min(1, Math.max(0, t)) ** 1.8;
export const ZONE_WEIGHT: Record<Zone, (v: number) => number> = {
  shadows: (v) => lateRise((0.85 - v) / 0.7),
  midtones: (v) => bell(v, 0.5, 0.22),
  highlights: (v) => lateRise((v - 0.15) / 0.7),
};

/**
 * The tint one wheel adds per unit of saturation, by its hue (0..359).
 * Lightroom picks a wheel's hue in its own wide working space (ProPhoto, linear), not in the
 * photo's sRGB. So on screen the hues bend: wheel 110 lands at 128 in sRGB terms, 210 at 195 and
 * 223 at 208, and the strength changes with hue too. Lightroom matched all three within 4 degrees
 * and the strength within 4%. The table runs a small tint of each hue through ProPhoto to sRGB,
 * scaled so the two calibration hues (110 and 210) average 1.
 */
export const WHEEL_TINT: Tint[] = (() => {
  // Linear ProPhoto (D50) to linear sRGB (D65), Bradford adapted. Rows add to 1, so grey stays grey.
  const m = [
    [2.03408, -0.72733, -0.30674],
    [-0.22881, 1.23173, -0.00292],
    [-0.00857, -0.15329, 1.16186],
  ];
  const raw = Array.from({ length: 360 }, (_, h) => {
    const [r, g, b] = hsvToRgb(h, 1, 1);
    const mean = (r + g + b) / 3, d = [r - mean, g - mean, b - mean];
    const [sr, sg, sb] = m.map((row) => row[0] * d[0] + row[1] * d[1] + row[2] * d[2]);
    return { x: sr - (sg + sb) / 2, y: (Math.sqrt(3) / 2) * (sg - sb) };
  });
  const unit = (Math.hypot(raw[110].x, raw[110].y) + Math.hypot(raw[210].x, raw[210].y)) / 2;
  return raw.map((t) => ({ x: t.x / unit, y: t.y / unit }));
})();
const wheelTint = (hue: number) => WHEEL_TINT[((Math.round(hue) % 360) + 360) % 360];

/** The wheel hue whose tint points closest to (x, y), and how long that tint is per unit of saturation. */
export function wheelFor(x: number, y: number) {
  const want = Math.atan2(y, x);
  let best = 0, gap = Infinity;
  WHEEL_TINT.forEach((t, h) => {
    const d = Math.abs(((Math.atan2(t.y, t.x) - want + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (d < gap) { gap = d; best = h; }
  });
  return { hue: best, reach: Math.hypot(WHEEL_TINT[best].x, WHEEL_TINT[best].y) };
}
/** Lightroom tints near-white much less (at 0.97 about a third as much): the tint fades out from WHITE_GUARD to 1. */
const WHITE_GUARD = 0.88;
const whiteGuard = (v: number) => 1 - 0.75 * smoothstep(WHITE_GUARD, 1, v);
/** The tone each wheel is solved at, and where the numbers table reads each zone's tint. */
export const ZONE_CENTRE: Record<Zone, number> = { shadows: 0.15, midtones: 0.5, highlights: 0.85 };

/** Reading a tint at a tone blends the nearby levels: each level weighs its share of pixels times a bell this wide. */
const TINT_READ_WIDTH = 0.12;
/** A tone needs this share of the photo's pixels nearby (bell-weighted) before its tint is trusted. */
export const MIN_COVER = 0.01;

/** The photo's tint at tone v, or null where too few pixels sit near v to say. */
export function castAt(c: Cast, v: number): Tint | null {
  let w = 0, x = 0, y = 0;
  for (let i = 0; i < TINT_BINS; i++) {
    const wi = c.cover[i] * bell(v, (i + 0.5) / TINT_BINS, TINT_READ_WIDTH);
    w += wi; x += wi * c.x[i]; y += wi * c.y[i];
  }
  return w < MIN_COVER ? null : { x: x / w, y: y / w };
}

/** The input tone that the tone sliders move onto v (bisection, the curve only rises). */
export function invertTone(v: number, s: Sliders) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (toneCurve(mid, s) < v) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * At saturation 100, a grey fully inside a wheel's zone takes on a tint of GRADE_STRENGTH.
 * 0.26 is fitted to Lightroom with one wheel at a time (midtones, then highlights, each at
 * saturation 50) on a phone photo: both moved the tint 0.12 at their peak. An earlier fit of 0.4
 * came from a full preset, where other sliders were moving the colour too.
 * Only one saturation was tested, so smaller saturations are assumed to scale down evenly.
 */
export const GRADE_STRENGTH = 0.26;
/** Saturation never goes above this. Past it a grade turns garish, and the model is least sure. */
export const GRADE_MAX_SAT = 50;
/** Below this the tint is measuring noise or scene, so the wheel is left at 0. */
export const GRADE_DEAD_ZONE = 3;

export const zeroGrade = (): Grade => ({ shadows: { hue: 0, sat: 0 }, midtones: { hue: 0, sat: 0 }, highlights: { hue: 0, sat: 0 } });

/** The tint a grade adds at tone v: each wheel, weighted by how much its zone covers v. */
export function gradeTint(v: number, g: Grade): Tint {
  let x = 0, y = 0;
  for (const z of ZONES) {
    if (!g[z].sat) continue;
    const t = wheelTint(g[z].hue), amt = ZONE_WEIGHT[z](v) * whiteGuard(v) * (g[z].sat / 100) * GRADE_STRENGTH;
    x += amt * t.x;
    y += amt * t.y;
  }
  return { x, y };
}


/** Solves a * out = b (Gaussian elimination with partial pivoting; the systems here are small and diagonally heavy). */
function solve(a: number[][], b: number[]) {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = i + 1; r < n; r++) {
      const f = m[r][i] / m[i][i];
      for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c];
    }
  }
  const out = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let acc = m[i][n];
    for (let c = i + 1; c < n; c++) acc -= m[i][c] * out[c];
    out[i] = acc / m[i][i];
  }
  return out;
}

/**
 * Where the model says the shoot's tint lands at each zone's centre tone, with these sliders
 * and this grade. The tone sliders move pixels between levels, so the tint at output tone c
 * is the shoot's tint at the input tone that lands on c (invertTone), plus the grade.
 * Saturation and Vibrance are taken to leave the tint where it is: Lightroom's Vibrance spares
 * warm tones, and assuming they scale it made the grade pick the opposite colour to fight it.
 * null for a zone with too few pixels to say.
 */
export function predictCast(shoot: Profile, s: Sliders, g: Grade, mix?: MixAdjust | null): Record<Zone, Tint | null> | undefined {
  if (!shoot.cast) return undefined;
  const m = mix ? mixTint(shoot, mix) : { x: 0, y: 0 };
  const out = {} as Record<Zone, Tint | null>;
  for (const z of ZONES) {
    const c = ZONE_CENTRE[z];
    const t = castAt(shoot.cast, invertTone(c, s));
    const add = gradeTint(c, g);
    out[z] = t && { x: t.x + m.x + add.x, y: t.y + m.y + add.y };
  }
  return out;
}

/**
 * Works out Color Grading from the tint of the reference and the shoot. Returns null when
 * either was measured before colour was (no `cast`), so there is nothing to compare.
 * `mix` is the Color Mixer, which Lightroom applies first: its change to the tint is counted
 * before the wheels are solved, so the two don't both push the same colour.
 *
 * 1. At each zone's centre tone, the tint still needed = the reference's tint there minus where
 *    the shoot's tint lands with the tone sliders and the mixer (predictCast with no grade).
 *    A zone with too few pixels in either photo needs 0.
 * 2. The zones overlap, so the three wheels are solved together: at each centre tone, the sum
 *    of every wheel's tint (weighted by ZONE_WEIGHT) must equal the tint needed there.
 * 3. Each wheel: hue = the angle of its tint, saturation = its length / GRADE_STRENGTH * 100.
 *    Saturation is capped at GRADE_MAX_SAT, and under GRADE_DEAD_ZONE the wheel stays at 0.
 */
export function mapGrade(ref: Profile, shoot: Profile, s: Sliders, mix?: MixAdjust | null): Grade | null {
  if (!ref.cast || !shoot.cast) return null;
  const landed = predictCast(shoot, s, zeroGrade(), mix)!;
  const need = ZONES.map((z) => {
    const r = castAt(ref.cast!, ZONE_CENTRE[z]), l = landed[z];
    return r && l ? { x: r.x - l.x, y: r.y - l.y } : { x: 0, y: 0 };
  });
  const w = ZONES.map((zi) => ZONES.map((zj) => ZONE_WEIGHT[zj](ZONE_CENTRE[zi])));
  const gx = solve(w, need.map((n) => n.x));
  const gy = solve(w, need.map((n) => n.y));
  const grade = zeroGrade();
  ZONES.forEach((z, i) => {
    const { hue, reach } = wheelFor(gx[i], gy[i]);
    const sat = Math.min(GRADE_MAX_SAT, (Math.hypot(gx[i], gy[i]) / (GRADE_STRENGTH * reach)) * 100);
    if (sat < GRADE_DEAD_ZONE) return;
    grade[z] = { hue, sat: Math.round(sat) };
  });
  return grade;
}

// ---------------------------------------------------------------------------
// Color Mixer
// ---------------------------------------------------------------------------
//
// Lightroom's Color Mixer (HSL) has eight colour ranges. Each has three sliders, -100..100:
// Hue turns the range's colours toward its neighbours, Saturation strengthens or mutes them,
// Luminance brightens or darkens them. A pixel sits between two range centres (BAND_CENTRE)
// and answers to both, in proportion to how near it is to each.
//
// The scene matters even more here than for Color Grading: the oranges in a garage are wood,
// in a fridge they are beer. A range is only matched when it covers enough of both the
// reference and the shoot (MIN_MIX_COVER), and every slider is kept small (MIX_CLAMP).

/** HSV hue in degrees, 0..360 (0 red, 60 yellow, 120 green, 180 cyan, 240 blue, 300 magenta). */
export function hsvHue(r: number, g: number, b: number) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (d <= 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const CENTRES = BANDS.map((b) => BAND_CENTRE[b]);

/**
 * The two ranges a hue sits between, how much it counts toward each (they add to 1) and its
 * distance in degrees from each range's centre (+ toward the next range, - toward the last).
 */
export function bandWeights(hue: number) {
  const h = ((hue % 360) + 360) % 360;
  let i = CENTRES.length - 1;
  while (CENTRES[i] > h) i--;
  const j = (i + 1) % CENTRES.length;
  const span = (CENTRES[j] - CENTRES[i] + 360) % 360 || 360;
  const t = (h - CENTRES[i]) / span;
  return [
    { band: i, weight: 1 - t, offset: t * span },
    { band: j, weight: t, offset: (t - 1) * span },
  ];
}

/** Hue +100 turns a range's colours this many degrees. */
export const MIX_HUE_DEG = 30;
/** Luminance +100 moves a fully saturated colour's luminance by this much (greys don't move). Preview only. */
export const MIX_LUM_STRENGTH = 0.15;
/** Each slider's limit. Past these the scene, not the look, is most likely what differs. */
export const MIX_CLAMP: Omit<BandAdjust, "lum"> = { hue: 30, sat: 40 };
/** Below this a slider stays at 0. */
export const MIX_DEAD_ZONE = 5;
/** Keeps the eight ranges' joint solve steady where neighbours can't be told apart (see mapMix). */
const MIX_RIDGE = 0.02;
/** A range must cover this much of both the reference and the shoot to be matched (cover: share of pixels x saturation). */
export const MIN_MIX_COVER = 0.01;
/**
 * Below this cover (in the reference or the shoot) a range's sliders are scaled down, to 0 at
 * MIN_MIX_COVER. A range that is a sliver of the photo says little about the look, but its slider
 * reaches every faint colour nearby: on Glenn's photos, yellow was 1.4% of the references and a
 * full Yellow -40 drained the brick and skin next to it in Lightroom.
 */
export const FULL_MIX_COVER = 0.04;

/**
 * The mixer's change to one pixel, given its HSV hue and saturation:
 * hue turn in degrees, saturation factor, and luminance change (before clipping).
 * Only true greys are spared: the change fades in up to MIX_FULL_SAT. Lightroom muted faint
 * colours (a fridge's warm white, saturation 0.04 to 0.2) as much as strong ones.
 */
const MIX_FULL_SAT = 0.04;

/**
 * Saturation sliders are weaker going up than down. In Lightroom Yellow -40 took the range to
 * about x0.6, but Red +40 only lifted faint reds (s 0.15) to x1.2 and strong ones (s 0.7) to
 * x1.1. A positive slider's share of its value is MIX_UP.base - MIX_UP.perSat x saturation.
 */
export const MIX_UP = { base: 0.55, perSat: 0.4 };
export const mixSatGain = (slider: number, sat: number) => (slider > 0 ? slider * Math.max(0, MIX_UP.base - MIX_UP.perSat * sat) : slider);

/**
 * Lightroom's Red range is much narrower than the gap to its neighbours: Red +40 changed HSV hues
 * 348 to 2 fully, half at 5, and nothing at 340 or from 12 on (oranges and pinks were left alone).
 */
export const RED_REACH = { centre: 356, full: 5, none: 13 };
const redWindow = (hue: number) => {
  const d = Math.abs(((hue - RED_REACH.centre + 540) % 360) - 180);
  return 1 - smoothstep(RED_REACH.full, RED_REACH.none, d);
};

export function mixAt(hue: number, sat: number, mix: MixAdjust) {
  const fade = smoothstep(0, MIX_FULL_SAT, sat);
  let dh = 0, k = 0, dl = 0;
  for (const { band, weight } of bandWeights(hue)) {
    const a = mix[BANDS[band]];
    if (!a) continue;
    dh += weight * (a.hue / 100) * MIX_HUE_DEG;
    k += weight * (BANDS[band] === "Red" ? redWindow(hue) : 1) * (mixSatGain(a.sat, sat) / 100);
    dl += weight * (a.lum / 100) * MIX_LUM_STRENGTH;
  }
  return { dh: dh * fade, k: 1 + k * fade, dl: dl * sat };
}

/** A colour's tint (chroma()) at HSV hue h, saturation s and luminance y, roughly: length s * value. */
function tintOf(hue: number, sat: number, lum: number): Tint {
  const a = (hue * Math.PI) / 180;
  const len = sat * Math.min(1, lum * 1.4);
  return { x: len * Math.cos(a), y: len * Math.sin(a) };
}

/**
 * How much the mixer moves the photo's average tint: each range's colour, at its measured
 * hue, saturation and luminance, before and after, weighted by how much of the photo it covers.
 * The same change is assumed at every brightness (the measurements don't say which tones hold
 * which colours).
 */
export function mixTint(shoot: Profile, mix: MixAdjust): Tint {
  if (!shoot.mix) return { x: 0, y: 0 };
  let x = 0, y = 0;
  BANDS.forEach((b, i) => {
    const a = mix[b];
    const cover = shoot.mix!.cover[i];
    if (!a || !cover) return;
    const h = BAND_CENTRE[b] + shoot.mix!.hue[i], sat = shoot.mix!.sat[i], lum = shoot.mix!.lum[i];
    const before = tintOf(h, sat, lum);
    const after = tintOf(h + (a.hue / 100) * MIX_HUE_DEG, clamp(sat * (1 + mixSatGain(a.sat, sat) / 100), 0, 1), lum);
    x += cover * (after.x - before.x);
    y += cover * (after.y - before.y);
  });
  return { x, y };
}

const finishMix = (key: "hue" | "sat", v: number) => {
  const c = clamp(v, -MIX_CLAMP[key], MIX_CLAMP[key]);
  return Math.abs(c) < MIX_DEAD_ZONE ? 0 : Math.round(c) || 0;
};

/**
 * How much range j's sliders reach range i's pixels, on average: the sum over range i's pixels
 * of (weight in i x weight in j), over the sum of their weight in i. 1 on its own would mean every
 * pixel sat dead on the range's centre. Only neighbours share pixels.
 */
export function reach(mix: NonNullable<Profile["mix"]>, i: number, j: number) {
  const n = BANDS.length, cover = mix.cover[i];
  if (!cover) return i === j ? 1 : 0;
  const prev = (i + n - 1) % n, next = (i + 1) % n;
  if (i === j) return (cover - mix.overlap[i] - mix.overlap[prev]) / cover;
  if (j === next) return mix.overlap[i] / cover;
  if (j === prev) return mix.overlap[prev] / cover;
  return 0;
}

/**
 * Works out the Color Mixer from each colour range of the reference and the shoot.
 * Returns null when either was measured before the mixer was (no `mix`).
 *
 * 1. For each range that covers at least MIN_MIX_COVER of both photos, the change still needed:
 *      hue: reference's average hue - shoot's average hue, in units of MIX_HUE_DEG
 *      saturation: reference's saturation / the shoot's after Vibrance and Saturation - 1
 * 2. A pixel between two ranges answers to both sliders, so a range's own slider moves its
 *    average only part of the way and its neighbours' sliders move it too (reach). The ranges
 *    are solved together: for each range, the sum over ranges of reach x slider = the change needed.
 * 3. x 100 for Lightroom units, clamped (MIX_CLAMP), small values go to 0 (MIX_DEAD_ZONE).
 * A range missing from either photo is null: there is nothing to copy, so its sliders stay at 0.
 *
 * Luminance stays at 0. How bright a colour is mostly says what the colour belongs to (dark red
 * toolboxes, bright red labels), and what is left once the tone sliders have done their part
 * moved with small changes to the measuring: it pointed one way, then the other, on the same photos.
 */
export function mapMix(ref: Profile, shoot: Profile, s: Sliders): MixAdjust | null {
  if (!ref.mix || !shoot.mix) return null;
  const rm = ref.mix, sm = shoot.mix;
  const used = BANDS.map((_, i) => rm.cover[i] >= MIN_MIX_COVER && sm.cover[i] >= MIN_MIX_COVER);
  const idx = BANDS.map((_, i) => i).filter((i) => used[i]);
  const out = Object.fromEntries(BANDS.map((b) => [b, null])) as MixAdjust;
  if (!idx.length) return out;
  const a = idx.map((i) => idx.map((j) => reach(sm, i, j)));
  const need = { hue: [] as number[], sat: [] as number[] };
  const toned = (i: number) => sm.sat[i] * toneSatAt(BAND_CENTRE[BANDS[i]] + sm.hue[i], sm.sat[i], sm.lum[i], s);
  for (const i of idx) {
    const sat = satCurve(clamp(toned(i), 0, 1), s);
    need.hue.push((rm.hue[i] - sm.hue[i]) / MIX_HUE_DEG);
    need.sat.push(sat > 0.01 ? rm.sat[i] / sat - 1 : 0);
  }
  // Ridge least squares: (AᵀA + λI) x = Aᵀ need. Where two ranges' pixels all sit between
  // them, the photo can't tell their sliders apart (A is nearly singular); the ridge then
  // shares the change between them instead of sending one up and the other down.
  const at = a[0].map((_, c) => a.map((row) => row[c]));
  const ata = at.map((row) => at.map((col) => row.reduce((acc, v, k) => acc + v * col[k], 0)));
  ata.forEach((row, i) => (row[i] += MIX_RIDGE));
  const fit = (b: number[]) => solve(ata, at.map((row) => row.reduce((acc, v, k) => acc + v * b[k], 0)));
  const hue = fit(need.hue), sat = fit(need.sat);
  idx.forEach((i, k) => {
    // A lift needs a bigger slider than a cut (MIX_UP).
    const up = sat[k] > 0 ? Math.max(0.05, MIX_UP.base - MIX_UP.perSat * clamp(toned(i), 0, 1)) : 1;
    const trust = smoothstep(MIN_MIX_COVER, FULL_MIX_COVER, Math.min(rm.cover[i], sm.cover[i]));
    out[BANDS[i]] = { hue: finishMix("hue", hue[k] * trust * 100), sat: finishMix("sat", (sat[k] / up) * trust * 100), lum: 0 };
  });
  return out;
}

export const zeroMix = (): MixAdjust => Object.fromEntries(BANDS.map((b) => [b, null])) as MixAdjust;

/**
 * Where the model puts each range of the shoot with these sliders and this mixer. A range's
 * pixels answer to its own sliders and its neighbours' (reach), as in mapMix.
 */
export function predictMix(shoot: Profile, s: Sliders, mix: MixAdjust) {
  if (!shoot.mix) return undefined;
  const sm = shoot.mix;
  return BANDS.map((_, i) => {
    const toned = sm.sat[i] * toneSatAt(BAND_CENTRE[BANDS[i]] + sm.hue[i], sm.sat[i], sm.lum[i], s);
    const base = satCurve(clamp(toned, 0, 1), s);
    const value = (b: Band, k: keyof BandAdjust) => (k === "sat" ? mixSatGain(mix[b]?.sat ?? 0, base) : (mix[b]?.[k] ?? 0));
    const total = (k: keyof BandAdjust) => BANDS.reduce((acc, b, j) => acc + reach(sm, i, j) * (value(b, k) / 100), 0);
    return {
      hue: sm.hue[i] + total("hue") * MIX_HUE_DEG,
      sat: clamp(base * (1 + total("sat")), 0, 1),
      lum: toneCurve(sm.lum[i], s) + total("lum") * MIX_LUM_STRENGTH * Math.max(0.2, base),
    };
  });
}
