/**
 * The numbers kept per photo. Nothing else about a photo is stored or sent:
 * the pixels are read on a canvas in the browser, measured, and dropped.
 * Luminance values are 0..1, measured on the sRGB-encoded image (what you see on screen).
 * Five tone and colour-strength numbers, plus the average tint at ten brightness levels (`cast`).
 */
export type Profile = {
  p5: number; // luminance at the 5th percentile: where the darks sit
  p50: number; // luminance at the 50th percentile: the middle tone
  p95: number; // luminance at the 95th percentile: where the brights sit
  contrast: number; // standard deviation of luminance: how spread out the tones are
  saturation: number; // mean HSV saturation, 0 (grey) to 1 (pure colour)
  cast?: Cast; // tint by brightness. Missing on photos measured before colour was (version 2)
  mix?: Mix; // the eight colour ranges. Missing on photos measured before the Color Mixer (versions 2 and 3)
};

/**
 * Lightroom's eight Color Mixer ranges, by the hue (degrees, HSV) each is centred on.
 * A pixel between two centres counts toward both, in proportion to how near it is.
 */
export const BANDS = ["Red", "Orange", "Yellow", "Green", "Aqua", "Blue", "Purple", "Magenta"] as const;
export type Band = (typeof BANDS)[number];
// Yellow is at 50, not 60: in Lightroom, Yellow -40 muted HSV hues 40 to 60 the most and reached
// down to 20, and did less past 60 than a range centred there would.
export const BAND_CENTRE: Record<Band, number> = {
  Red: 0, Orange: 30, Yellow: 50, Green: 120, Aqua: 180, Blue: 240, Purple: 270, Magenta: 300,
};

/**
 * The photo's colours, per Color Mixer range (arrays in BANDS order). Each pixel counts in
 * proportion to its saturation, and near-greys not at all (see MIX_MIN_SAT in measure.ts):
 * their hue is noise. So a range's averages are mostly its most colourful pixels.
 *   cover: how much of the photo is in the range: the share of its pixels, times their saturation
 *   hue: their average hue, in degrees from the range's centre (+ toward the next range)
 *   sat: their average HSV saturation, 0..1
 *   lum: their average luminance, 0..1
 *   overlap: how much of the photo is shared by this range and the next (as cover, with each
 *            pixel's weight in one times its weight in the other). Neighbouring ranges' sliders reach
 *            each other's pixels; this says how much, so the eight can be solved together.
 */
export type Mix = { cover: number[]; hue: number[]; sat: number[]; lum: number[]; overlap: number[] };

/** One Color Mixer range in Lightroom units, -100..100 each. The Generator leaves `lum` at 0 (see mapMix). */
export type BandAdjust = { hue: number; sat: number; lum: number };
/** null for a range that isn't in both the reference and the shoot: it is left at 0. */
export type MixAdjust = Record<Band, BandAdjust | null>;

/** The three tone zones that Lightroom's Color Grading works on. */
export const ZONES = ["shadows", "midtones", "highlights"] as const;
export type Zone = (typeof ZONES)[number];

/**
 * The average tint of the photo at TINT_BINS brightness levels (0-10%, 10-20%, ... 90-100%).
 * A tint is a 2D vector, 0, 0 for grey (see chroma() in sliders.ts):
 *   x: red (+) against cyan (-). y: green (+) against blue and magenta (-). Hue = atan2(y, x).
 * cover: the share of the photo's pixels at that level.
 */
export const TINT_BINS = 10;
export type Cast = { x: number[]; y: number[]; cover: number[] };
export type Tint = { x: number; y: number };

/** Color Grading for one zone, in Lightroom units: hue 0..359 degrees, saturation 0..100. */
export type ZoneGrade = { hue: number; sat: number };
export type Grade = Record<Zone, ZoneGrade>;

/**
 * Model versions: 2 tones and colour strength, 3 adds tint (Color Grading), 4 adds the
 * Color Mixer ranges. A set of photos gets the lowest version every photo in it has.
 */
export type ModelVersion = 2 | 3 | 4;

/** Several photos averaged into one profile. */
export type ShootProfile = { version: ModelVersion; count: number; average: Profile; images: Profile[] };

/**
 * A saved look. `reference` is the average of the reference photos (one photo before
 * version 4); `images` and `count` hold each reference photo's numbers.
 */
export type LookProfile = { version: ModelVersion; reference: Profile; count?: number; images?: Profile[] };

export const SLIDER_KEYS = [
  "Exposure2012",
  "Contrast2012",
  "Highlights2012",
  "Shadows2012",
  "Whites2012",
  "Blacks2012",
  "Vibrance",
  "Saturation",
] as const;
export type SliderKey = (typeof SLIDER_KEYS)[number];
export type Sliders = Record<SliderKey, number>;

/** Camera Raw names for each Color Grading wheel (Lightroom stores shadows and highlights under SplitToning*). */
export const GRADE_CRS: Record<Zone, { hue: string; sat: string }> = {
  shadows: { hue: "SplitToningShadowHue", sat: "SplitToningShadowSaturation" },
  midtones: { hue: "ColorGradeMidtoneHue", sat: "ColorGradeMidtoneSat" },
  highlights: { hue: "SplitToningHighlightHue", sat: "SplitToningHighlightSaturation" },
};

/** Camera Raw names for one Color Mixer range. */
export const mixCrs = (b: Band) => ({ hue: `HueAdjustment${b}`, sat: `SaturationAdjustment${b}`, lum: `LuminanceAdjustment${b}` });
