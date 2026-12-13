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
 * Colour comes from Color Grading (the last section): a tint for the shadows, midtones and
 * highlights, worked out from how the photos' average tint differs at each brightness.
 *
 * Not touched: white balance (Temperature) and Tint. See WHITE_BALANCE_NOTE.
 */
import { TINT_BINS, ZONES, type Cast, type Grade, type Profile, type Sliders, type Tint, type Zone } from "./types.ts";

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

/** How much each wheel covers a tone. They overlap, as Lightroom's do with Blending at its default 50. */
export const ZONE_WEIGHT: Record<Zone, (v: number) => number> = {
  shadows: (v) => 1 - smoothstep(0.1, 0.55, v),
  midtones: (v) => bell(v, 0.5, 0.22),
  highlights: (v) => smoothstep(0.45, 0.9, v),
};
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
 * 0.4 is fitted to one real Lightroom result (a phone photo with a measured preset applied):
 * Lightroom's wheels moved the tint about twice as far as the first guess of 0.2.
 * Lightroom's engine still differs, so this is a stand-in, not a match.
 */
export const GRADE_STRENGTH = 0.4;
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
    const a = (g[z].hue * Math.PI) / 180, amt = ZONE_WEIGHT[z](v) * (g[z].sat / 100) * GRADE_STRENGTH;
    x += amt * Math.cos(a);
    y += amt * Math.sin(a);
  }
  return { x, y };
}


/** Solves a 3x3 system a * out = b (Gaussian elimination, the matrix is well conditioned). */
function solve3(a: number[][], b: number[]) {
  const m = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < 3; i++) {
    for (let r = i + 1; r < 3; r++) {
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c];
    }
  }
  const out = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let acc = m[i][3];
    for (let c = i + 1; c < 3; c++) acc -= m[i][c] * out[c];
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
export function predictCast(shoot: Profile, s: Sliders, g: Grade): Record<Zone, Tint | null> | undefined {
  if (!shoot.cast) return undefined;
  const out = {} as Record<Zone, Tint | null>;
  for (const z of ZONES) {
    const c = ZONE_CENTRE[z];
    const t = castAt(shoot.cast, invertTone(c, s));
    const add = gradeTint(c, g);
    out[z] = t && { x: t.x + add.x, y: t.y + add.y };
  }
  return out;
}

/**
 * Works out Color Grading from the tint of the reference and the shoot. Returns null when
 * either was measured before colour was (no `cast`), so there is nothing to compare.
 *
 * 1. At each zone's centre tone, the tint still needed = the reference's tint there minus where
 *    the shoot's tint lands with the tone sliders (predictCast with no grade).
 *    A zone with too few pixels in either photo needs 0.
 * 2. The zones overlap, so the three wheels are solved together: at each centre tone, the sum
 *    of every wheel's tint (weighted by ZONE_WEIGHT) must equal the tint needed there.
 * 3. Each wheel: hue = the angle of its tint, saturation = its length / GRADE_STRENGTH * 100.
 *    Saturation is capped at GRADE_MAX_SAT, and under GRADE_DEAD_ZONE the wheel stays at 0.
 */
export function mapGrade(ref: Profile, shoot: Profile, s: Sliders): Grade | null {
  if (!ref.cast || !shoot.cast) return null;
  const landed = predictCast(shoot, s, zeroGrade())!;
  const need = ZONES.map((z) => {
    const r = castAt(ref.cast!, ZONE_CENTRE[z]), l = landed[z];
    return r && l ? { x: r.x - l.x, y: r.y - l.y } : { x: 0, y: 0 };
  });
  const w = ZONES.map((zi) => ZONES.map((zj) => ZONE_WEIGHT[zj](ZONE_CENTRE[zi])));
  const gx = solve3(w, need.map((n) => n.x));
  const gy = solve3(w, need.map((n) => n.y));
  const grade = zeroGrade();
  ZONES.forEach((z, i) => {
    const sat = Math.min(GRADE_MAX_SAT, (Math.hypot(gx[i], gy[i]) / GRADE_STRENGTH) * 100);
    if (sat < GRADE_DEAD_ZONE) return;
    const hue = Math.round(((Math.atan2(gy[i], gx[i]) * 180) / Math.PI + 360) % 360) % 360;
    grade[z] = { hue, sat: Math.round(sat) };
  });
  return grade;
}
