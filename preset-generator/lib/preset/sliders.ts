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

/**
 * How much each wheel covers a tone. They overlap, as Lightroom's do with Blending at its default 50.
 * Fitted to Lightroom with one wheel at a time on a phone photo: the midtones wheel peaks at 0.5
 * and is half gone by 0.25 and 0.75; the highlights wheel already shows at 0.3 and is a third of
 * the way at 0.5. The shadows wheel is taken to mirror the highlights wheel.
 */
export const ZONE_WEIGHT: Record<Zone, (v: number) => number> = {
  shadows: (v) => 1 - smoothstep(0.1, 0.75, v),
  midtones: (v) => bell(v, 0.5, 0.22),
  highlights: (v) => smoothstep(0.25, 0.9, v),
};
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
    const a = (g[z].hue * Math.PI) / 180, amt = ZONE_WEIGHT[z](v) * whiteGuard(v) * (g[z].sat / 100) * GRADE_STRENGTH;
    x += amt * Math.cos(a);
    y += amt * Math.sin(a);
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
    const sat = Math.min(GRADE_MAX_SAT, (Math.hypot(gx[i], gy[i]) / GRADE_STRENGTH) * 100);
    if (sat < GRADE_DEAD_ZONE) return;
    const hue = Math.round(((Math.atan2(gy[i], gx[i]) * 180) / Math.PI + 360) % 360) % 360;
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
 * The mixer's change to one pixel, given its HSV hue and saturation:
 * hue turn in degrees, saturation factor, and luminance change (before clipping).
 * Only true greys are spared: the change fades in up to MIX_FULL_SAT. Lightroom muted faint
 * colours (a fridge's warm white, saturation 0.04 to 0.2) as much as strong ones.
 */
const MIX_FULL_SAT = 0.04;
export function mixAt(hue: number, sat: number, mix: MixAdjust) {
  const fade = smoothstep(0, MIX_FULL_SAT, sat);
  let dh = 0, k = 0, dl = 0;
  for (const { band, weight } of bandWeights(hue)) {
    const a = mix[BANDS[band]];
    if (!a) continue;
    dh += weight * (a.hue / 100) * MIX_HUE_DEG;
    k += weight * (a.sat / 100);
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
    const after = tintOf(h + (a.hue / 100) * MIX_HUE_DEG, clamp(sat * (1 + a.sat / 100), 0, 1), lum);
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
  for (const i of idx) {
    const sat = satCurve(sm.sat[i], s);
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
    out[BANDS[i]] = { hue: finishMix("hue", hue[k] * 100), sat: finishMix("sat", sat[k] * 100), lum: 0 };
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
  const total = (i: number, k: keyof BandAdjust) =>
    BANDS.reduce((acc, b, j) => acc + reach(sm, i, j) * ((mix[b]?.[k] ?? 0) / 100), 0);
  return BANDS.map((_, i) => {
    const base = satCurve(sm.sat[i], s);
    return {
      hue: sm.hue[i] + total(i, "hue") * MIX_HUE_DEG,
      sat: clamp(base * (1 + total(i, "sat")), 0, 1),
      lum: toneCurve(sm.lum[i], s) + total(i, "lum") * MIX_LUM_STRENGTH * Math.max(0.2, base),
    };
  });
}
