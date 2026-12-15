import { channelCurve, gradeTint, hsvHue, hsvToRgb, mixAt, satCurve, tintToRgb, toneCurve, toneRgb } from "./sliders.ts";
import { luma } from "./measure.ts";
import { BANDS, ZONES, type Grade, type MixAdjust, type Sliders } from "./types.ts";

/**
 * Applies the sliders to RGBA bytes for the before/after preview, using the same model
 * as the mapping, fitted to Lightroom one slider at a time. Lightroom's own engine still differs.
 */
export function adjust(src: Uint8ClampedArray, s: Sliders, grade?: Grade | null, mix?: MixAdjust | null) {
  const out = new Uint8ClampedArray(src.length);
  const lut = new Float32Array(1025);
  const part = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) {
    lut[i] = toneCurve(i / 1024, s);
    part[i] = channelCurve(i / 1024, s);
  }
  const fullAt = (v: number) => lut[Math.round(Math.min(1, Math.max(0, v)) * 1024)];
  const partAt = (v: number) => part[Math.round(Math.min(1, Math.max(0, v)) * 1024)];
  const doSat = s.Saturation !== 0 || s.Vibrance !== 0;
  const doMix = !!mix && BANDS.some((b) => mix[b] && (mix[b]!.hue || mix[b]!.sat || mix[b]!.lum));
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
    // Tone: as Lightroom, Exposure, Contrast, Whites and Blacks run on each channel (which
    // changes colour strength) and Highlights and Shadows move R, G and B together (toneRgb).
    [r, g, b] = toneRgb(r, g, b, partAt, fullAt);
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
    // Color Mixer: turn, strengthen and brighten the pixel by its colour range, as Lightroom
    // does before Color Grading. Hue and saturation change in HSV, then R, G and B are scaled
    // together to land on the new luminance (scaling keeps the new hue and saturation).
    if (doMix) {
      const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      if (d > 1e-5) {
        const y0 = luma(r, g, b), sat = d / max;
        const { dh, k, dl } = mixAt(hsvHue(r, g, b), sat, mix!);
        [r, g, b] = hsvToRgb((hsvHue(r, g, b) + dh + 360) % 360, Math.min(1, sat * k), max);
        const y1 = luma(r, g, b), target = Math.max(0, y0 + dl);
        if (y1 > 1e-5) {
          const f = Math.min(target / y1, 1 / Math.max(r, g, b, 1e-5));
          r *= f; g *= f; b *= f;
        }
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
