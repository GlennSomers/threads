// The adjustment model. The slider fit and the before/after preview both use these
// functions, so the preview shows what the fitted numbers do. It approximates Lightroom.
// It is not Adobe's processing.
import { clamp, linearToSrgb, smoothstep, srgbToLinear } from "./color.ts";

export type Tone = {
  exposure: number; // stops
  contrast: number; // -100..100
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
};

export const ZERO_TONE: Tone = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0 };

const bump = (x: number, centre: number, width: number) => Math.exp(-(((x - centre) / width) ** 2));
const sCurve = (x: number) => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));

/** Maps a luma value (0..1, sRGB encoded) through the tone sliders. */
export function toneCurve(v: number, t: Tone) {
  let x = linearToSrgb(Math.min(1, srgbToLinear(v) * Math.pow(2, t.exposure)));
  x +=
    0.18 * ((t.shadows / 100) * bump(x, 0.25, 0.16) + (t.highlights / 100) * bump(x, 0.75, 0.16)) +
    0.12 * ((t.blacks / 100) * bump(x, 0, 0.12) + (t.whites / 100) * bump(x, 1, 0.12));
  x = clamp(x, 0, 1);
  x += (t.contrast / 100) * 0.6 * (sCurve(x) - x);
  return clamp(x, 0, 1);
}

/** Global saturation and vibrance on an HSV saturation value. */
export function satCurve(s: number, saturation: number, vibrance: number) {
  return clamp(s * (1 + saturation / 100) * (1 + (vibrance / 100) * (1 - s)), 0, 1);
}

// Scale factors that turn slider units into model changes. Fit and preview share them.
export const BAND_LUM_SCALE = 0.4; // LuminanceAdjustment 100 adds 0.4 to a fully in-band pixel
export const BAND_HUE_DEGREES = 30; // HueAdjustment 100 turns hue by 30 degrees
export const GRADE_SCALE = 300; // ColorGrade Sat 100 adds a tint with a range of 1/3
export const VIGNETTE_SCALE = 0.8;
export const VIGNETTE_PER_UNIT = 320; // edge/centre ratio change of 1 = amount 320, measured against render()

export const vignetteFalloff = (r: number) => smoothstep(0.35, 1, r);
export const shadowWeight = (y: number) => 1 - smoothstep(0.1, 0.5, y);
export const highlightWeight = (y: number) => smoothstep(0.5, 0.9, y);
export const colourWeight = (s: number) => smoothstep(0.05, 0.25, s);
export const midWeight = (y: number) => bump(y, 0.5, 0.3);
