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
};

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

/** Several selects averaged into one shoot profile. */
export type ShootProfile = { version: 2 | 3; count: number; average: Profile; images: Profile[] };

/** A saved look: the profile of one reference photo. */
export type LookProfile = { version: 2 | 3; reference: Profile };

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
