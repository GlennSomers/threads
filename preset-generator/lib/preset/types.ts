/**
 * The five numbers kept per photo. Nothing else about a photo is stored or sent:
 * the pixels are read on a canvas in the browser, measured, and dropped.
 * Luminance values are 0..1, measured on the sRGB-encoded image (what you see on screen).
 */
export type Profile = {
  p5: number; // luminance at the 5th percentile: where the darks sit
  p50: number; // luminance at the 50th percentile: the middle tone
  p95: number; // luminance at the 95th percentile: where the brights sit
  contrast: number; // standard deviation of luminance: how spread out the tones are
  saturation: number; // mean HSV saturation, 0 (grey) to 1 (pure colour)
};

/** Several selects averaged into one shoot profile. */
export type ShootProfile = { version: 2; count: number; average: Profile; images: Profile[] };

/** A saved look: the profile of one reference photo. */
export type LookProfile = { version: 2; reference: Profile };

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
