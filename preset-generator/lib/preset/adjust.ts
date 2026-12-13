import { gradeTint, satCurve, tintToRgb, toneCurve } from "./sliders.ts";
import { luma } from "./measure.ts";
import { ZONES, type Grade, type Sliders } from "./types.ts";

/**
 * Applies the sliders to RGBA bytes for the before/after preview, using the same model
 * as the mapping. An approximation: Lightroom's own engine will differ.
 */
export function adjust(src: Uint8ClampedArray, s: Sliders, grade?: Grade) {
  const out = new Uint8ClampedArray(src.length);
  const lut = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) lut[i] = toneCurve(i / 1024, s);
  const doSat = s.Saturation !== 0 || s.Vibrance !== 0;
  // Color Grading: the RGB change to add at each tone, worked out once per tone like the curve.
  const doGrade = !!grade && ZONES.some((z) => grade[z].sat > 0);
  const tint = new Float32Array(1025 * 3);
  if (doGrade) {
    for (let i = 0; i <= 1024; i++) {
      const t = gradeTint(i / 1024, grade!);
      tint.set(tintToRgb(t.x, t.y), i * 3);
    }
  }

  for (let i = 0; i < src.length; i += 4) {
    let r = src[i] / 255, g = src[i + 1] / 255, b = src[i + 2] / 255;
    // Tone: move the pixel's luminance along the curve and scale R, G and B together,
    // which keeps its hue and saturation.
    const y = luma(r, g, b);
    const y2 = lut[Math.round(y * 1024)];
    if (y > 1e-4) {
      const k = y2 / y;
      r = Math.min(1, r * k); g = Math.min(1, g * k); b = Math.min(1, b * k);
    } else {
      r = g = b = y2;
    }
    // Colour: move each channel toward or away from the pixel's luminance. Luminance stays
    // put, so colour changes don't move the tones. The factor is solved so the pixel's HSV
    // saturation lands exactly on satCurve(), then capped so no channel leaves 0..1.
    if (doSat) {
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      const y3 = luma(r, g, b);
      if (d > 1e-5 && max > 0) {
        const target = satCurve(d / max, s);
        const denom = d - target * (max - y3);
        let f = denom > 1e-6 ? (target * y3) / denom : Infinity;
        if (min < y3) f = Math.min(f, y3 / (y3 - min));
        if (max > y3) f = Math.min(f, (1 - y3) / (max - y3));
        r = y3 + (r - y3) * f; g = y3 + (g - y3) * f; b = y3 + (b - y3) * f;
      }
    }
    // Grade: add the tint for the pixel's tone. The change has no luminance of its own.
    if (doGrade) {
      const j = Math.round(luma(r, g, b) * 1024) * 3;
      r += tint[j]; g += tint[j + 1]; b += tint[j + 2];
    }
    out[i] = r * 255; out[i + 1] = g * 255; out[i + 2] = b * 255; out[i + 3] = 255;
  }
  return out;
}
