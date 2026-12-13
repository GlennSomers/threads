import { bandWeights, clamp, hsvToRgb, hueToChroma, luma, rgbToHsv, srgbToLinear, linearToSrgb } from "./color.ts";
import { blurRadius, boxBlur } from "./measure.ts";
import {
  BAND_HUE_DEGREES, BAND_LUM_SCALE, GRADE_SCALE, VIGNETTE_SCALE,
  colourWeight, highlightWeight, midWeight, satCurve, shadowWeight, toneCurve, vignetteFalloff, type Tone,
} from "./model.ts";
import { BANDS } from "./types.ts";

/**
 * Applies slider values to RGBA bytes for the before/after preview. Uses the same model as
 * the fit. It is a close sketch of the look, not a copy of Lightroom's rendering.
 */
export function render(src: Uint8ClampedArray, w: number, h: number, v: Record<string, number>) {
  const out = new Uint8ClampedArray(src.length);
  const n = w * h;
  const tone: Tone = {
    exposure: v.Exposure2012 ?? 0, contrast: v.Contrast2012 ?? 0, highlights: v.Highlights2012 ?? 0,
    shadows: v.Shadows2012 ?? 0, whites: v.Whites2012 ?? 0, blacks: v.Blacks2012 ?? 0,
  };
  // Tone curve as a lookup table: 1024 steps is plenty for 8-bit output.
  const lut = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) lut[i] = toneCurve(i / 1024, tone);

  const Y = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = luma(src[i * 4] / 255, src[i * 4 + 1] / 255, src[i * 4 + 2] / 255);
  const clarity = (v.Clarity2012 ?? 0) / 100;
  const blurred = clarity !== 0 ? boxBlur(Y, w, h, blurRadius(w, h)) : null;

  const hueAdj = BANDS.map((b) => ((v[`HueAdjustment${b}`] ?? 0) / 100) * BAND_HUE_DEGREES);
  const satAdj = BANDS.map((b) => (v[`SaturationAdjustment${b}`] ?? 0) / 100);
  const lumAdj = BANDS.map((b) => ((v[`LuminanceAdjustment${b}`] ?? 0) / 100) * BAND_LUM_SCALE);
  const hasHsl = [...hueAdj, ...satAdj, ...lumAdj].some((x) => x !== 0);
  const shTint = hueToChroma(v.ColorGradeShadowHue ?? 0).map((c) => (c * (v.ColorGradeShadowSat ?? 0)) / GRADE_SCALE);
  const hiTint = hueToChroma(v.ColorGradeHighlightHue ?? 0).map((c) => (c * (v.ColorGradeHighlightSat ?? 0)) / GRADE_SCALE);
  const sat = v.Saturation ?? 0, vib = v.Vibrance ?? 0;
  const vig = ((v.PostCropVignetteAmount ?? 0) / 100) * VIGNETTE_SCALE;
  const cx = (w - 1) / 2, cy = (h - 1) / 2, maxR = Math.hypot(cx, cy) || 1;
  const bw = new Array(8).fill(0);

  for (let i = 0; i < n; i++) {
    let r = src[i * 4] / 255, g = src[i * 4 + 1] / 255, b = src[i * 4 + 2] / 255;
    const y = Y[i];

    // Tone: move luma along the curve and scale RGB with it, which keeps the colour.
    let y2 = lut[Math.round(y * 1024)];
    if (blurred) y2 = clamp(y2 + clarity * (y - blurred[i]) * midWeight(y2), 0, 1);
    if (y > 1e-4) {
      const k = y2 / y;
      r *= k; g *= k; b *= k;
    } else {
      r = g = b = y2;
    }
    r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1);

    // Colour: global saturation and vibrance, then the HSL bands.
    let [hue, s, val] = rgbToHsv(r, g, b);
    s = satCurve(s, sat, vib);
    if (hasHsl && s > 0.02) {
      bandWeights(hue, bw);
      const cw = colourWeight(s);
      let dh = 0, ds = 0, dl = 0;
      for (let k = 0; k < 8; k++) {
        if (!bw[k]) continue;
        dh += bw[k] * hueAdj[k];
        ds += bw[k] * satAdj[k];
        dl += bw[k] * lumAdj[k];
      }
      hue += dh * cw;
      s = clamp(s * (1 + ds * cw), 0, 1);
      val = clamp(val + dl * cw, 0, 1);
    }
    [r, g, b] = hsvToRgb(hue, s, val);

    // Colour grading on shadows and highlights.
    const y3 = luma(r, g, b);
    const ws = shadowWeight(y3), wh = highlightWeight(y3);
    r += shTint[0] * ws + hiTint[0] * wh;
    g += shTint[1] * ws + hiTint[1] * wh;
    b += shTint[2] * ws + hiTint[2] * wh;

    if (vig !== 0) {
      const px = i % w, py = (i - px) / w;
      const f = 1 + vig * vignetteFalloff(Math.hypot(px - cx, py - cy) / maxR);
      r = linearToSrgb(clamp(srgbToLinear(clamp(r, 0, 1)) * f, 0, 1));
      g = linearToSrgb(clamp(srgbToLinear(clamp(g, 0, 1)) * f, 0, 1));
      b = linearToSrgb(clamp(srgbToLinear(clamp(b, 0, 1)) * f, 0, 1));
    }

    out[i * 4] = r * 255;
    out[i * 4 + 1] = g * 255;
    out[i * 4 + 2] = b * 255;
    out[i * 4 + 3] = 255;
  }
  return out;
}
