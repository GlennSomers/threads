import { BAND_CENTRES } from "./types.ts";

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

export const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function srgbToLinear(v: number) {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(v: number) {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

export function smoothstep(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** RGB 0..1 to HSV with hue in degrees. */
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max > 1e-6 ? d / max : 0, max];
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

/** Signed difference a - b on the hue circle, in -180..180. */
export function hueDiff(a: number, b: number) {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/**
 * Soft membership of a hue in Lightroom's eight bands. Each hue sits between two band
 * centres and is split between them, so the weights always add up to 1.
 */
export function bandWeights(h: number, out: number[]) {
  for (let i = 0; i < 8; i++) out[i] = 0;
  h = ((h % 360) + 360) % 360;
  for (let i = 0; i < 8; i++) {
    const a = BAND_CENTRES[i];
    const b = i === 7 ? 360 : BAND_CENTRES[i + 1];
    if (h >= a && h < b) {
      const t = (h - a) / (b - a);
      out[i] = 1 - t;
      out[(i + 1) % 8] = t;
      return out;
    }
  }
  return out;
}

/** Chroma vector (an RGB triple with its grey part removed) to a hue and a strength. */
export function chromaToHueSat(d: [number, number, number]) {
  const mean = (d[0] + d[1] + d[2]) / 3;
  const c: [number, number, number] = [d[0] - mean, d[1] - mean, d[2] - mean];
  const range = Math.max(...c) - Math.min(...c);
  const [h] = rgbToHsv(0.5 + c[0], 0.5 + c[1], 0.5 + c[2]);
  return { hue: h, strength: range };
}

/** A hue as a grey-free RGB vector with a range of 1. */
export function hueToChroma(h: number): [number, number, number] {
  const [r, g, b] = hsvToRgb(h, 1, 1);
  const mean = (r + g + b) / 3;
  return [r - mean, g - mean, b - mean];
}

export function quantile(hist: number[], q: number) {
  let acc = 0;
  const n = hist.length;
  for (let i = 0; i < n; i++) {
    const next = acc + hist[i];
    if (next >= q) {
      const within = hist[i] > 0 ? (q - acc) / hist[i] : 0.5;
      return (i + within) / n;
    }
    acc = next;
  }
  return 1;
}
