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
 * Not touched: white balance (Temperature) and Tint. See WHITE_BALANCE_NOTE.
 */
import type { Profile, Sliders } from "./types.ts";

export const WHITE_BALANCE_NOTE =
  "White balance and tint are left alone. They belong to each photo: the light changes from frame to frame, " +
  "so one fixed value in a preset would push some photos the wrong way. Set them per photo, then apply the preset.";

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

/** Exposure: multiplies the light by 2^stops, as a camera exposure change would. */
export const applyExposure = (v: number, stops: number) => toSrgb(Math.min(1, toLinear(v) * 2 ** stops));

/** Contrast: stretches tones away from (or squeezes them toward) the middle, 0.5. +100 doubles the spread. */
export const CONTRAST_PIVOT = 0.5;
export const applyContrast = (v: number, contrast: number) =>
  clamp(CONTRAST_PIVOT + (v - CONTRAST_PIVOT) * (1 + contrast / 100), 0, 1);

/**
 * Highlights, Shadows, Whites, Blacks: each adds to the tones in its own range.
 * At +100 a tone fully in range moves by STRENGTH (0.20 = a fifth of the scale).
 */
export const STRENGTH = { highlights: 0.2, shadows: 0.2, whites: 0.12, blacks: 0.12 };
export const RANGE = {
  highlights: (v: number) => bell(v, 0.75, 0.2), // bright tones, centred on 75%
  shadows: (v: number) => bell(v, 0.25, 0.2), // dark tones, centred on 25%
  whites: (v: number) => smoothstep(0.7, 1, v), // the top end
  blacks: (v: number) => 1 - smoothstep(0, 0.3, v), // the bottom end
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
 * Saturation scales every colour by the same factor. Vibrance scales muted colours
 * more than strong ones: a colour at saturation s gets (1 + vibrance * (1 - s)).
 */
export function satCurve(sat: number, s: Sliders) {
  return clamp(sat * (1 + s.Saturation / 100) * (1 + (s.Vibrance / 100) * (1 - sat)), 0, 1);
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

// A range slider is only asked to move a tone if that tone sits at least partly in its
// range. Below this weight the slider would need a huge value for a small move, so the
// weight is floored here and the clamp caps the rest.
const MIN_WEIGHT = 0.2;

// The p95 gap is split between Highlights (2/3) and Whites (1/3), and the p5 gap between
// Shadows (2/3) and Blacks (1/3). Lightroom users reach for Highlights and Shadows first.
const MAIN_SHARE = 2 / 3;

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
 * 1. Exposure and Contrast, solved together in three rounds:
 *    - Contrast = (reference spread / shoot spread after exposure - 1) * 100.
 *      Exposure also widens or narrows the spread, so the shoot spread is scaled by
 *      the exposure curve's slope at the shoot's middle tone.
 *    - Exposure = log2(linear light of target middle / linear light of shoot middle).
 *      The target is the middle tone that lands on the reference's p50 once Contrast
 *      has stretched around 0.5.
 * 2. Highlights and Whites close the remaining gap at p95. Shadows and Blacks close it at p5.
 *    Each slider = (its share of the gap) / (its strength * its weight at that tone) * 100.
 * 3. Vibrance and Saturation each take half the change in mean saturation (in ratio terms):
 *    k = sqrt(reference / shoot), Saturation = (k - 1) * 100,
 *    Vibrance = (k - 1) / (1 - shoot saturation) * 100.
 *
 * Every value is clamped (CLAMPS), small values go to 0 (DEAD_ZONE), Exposure keeps two
 * decimals and the rest are whole numbers, as Lightroom shows them.
 */
export function mapSliders(ref: Profile, shoot: Profile): Sliders {
  const s = zero();

  // 1. Exposure and Contrast.
  let exposure = 0, contrast = 0;
  for (let round = 0; round < 3; round++) {
    const target = clamp(CONTRAST_PIVOT + (ref.p50 - CONTRAST_PIVOT) / (1 + contrast / 100), 0.01, 0.99);
    exposure = clamp(Math.log2(toLinear(target) / Math.max(1e-4, toLinear(shoot.p50))), -CLAMPS.Exposure2012, CLAMPS.Exposure2012);
    const h = 0.01;
    const slope = (applyExposure(Math.min(1, shoot.p50 + h), exposure) - applyExposure(Math.max(0, shoot.p50 - h), exposure)) / (2 * h);
    const spread = shoot.contrast * slope;
    contrast = spread > 1e-3 ? clamp((ref.contrast / spread - 1) * 100, -CLAMPS.Contrast2012, CLAMPS.Contrast2012) : 0;
  }
  s.Exposure2012 = finish("Exposure2012", exposure, 2);
  s.Contrast2012 = finish("Contrast2012", contrast);

  // 2. The four range sliders, from where p95 and p5 land after Exposure and Contrast.
  const hi = toneCurve(shoot.p95, s);
  const lo = toneCurve(shoot.p5, s);
  const gapHi = ref.p95 - hi;
  const gapLo = ref.p5 - lo;
  const solve = (gap: number, share: number, strength: number, weight: number) =>
    ((gap * share) / (strength * Math.max(MIN_WEIGHT, weight))) * 100;
  s.Highlights2012 = finish("Highlights2012", solve(gapHi, MAIN_SHARE, STRENGTH.highlights, RANGE.highlights(hi)));
  s.Whites2012 = finish("Whites2012", solve(gapHi, 1 - MAIN_SHARE, STRENGTH.whites, RANGE.whites(hi)));
  s.Shadows2012 = finish("Shadows2012", solve(gapLo, MAIN_SHARE, STRENGTH.shadows, RANGE.shadows(lo)));
  s.Blacks2012 = finish("Blacks2012", solve(gapLo, 1 - MAIN_SHARE, STRENGTH.blacks, RANGE.blacks(lo)));

  // 3. Vibrance and Saturation.
  if (shoot.saturation > 0.02 && ref.saturation > 0) {
    const k = Math.sqrt(ref.saturation / shoot.saturation);
    s.Saturation = finish("Saturation", (k - 1) * 100);
    s.Vibrance = finish("Vibrance", ((k - 1) / Math.max(0.05, 1 - shoot.saturation)) * 100);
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
    saturation: satCurve(shoot.saturation, s),
  };
}
