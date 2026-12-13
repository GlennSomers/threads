import type { Profile, ShootProfile } from "./types.ts";

/** Rec. 709 luma on sRGB-encoded values, 0..1. */
export const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** HSV saturation, 0..1. */
export function hsvSaturation(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  return max > 0 ? (max - Math.min(r, g, b)) / max : 0;
}

// Near-black pixels have unstable saturation (sensor noise swings it 0..1), so they are skipped.
const SAT_MIN_BRIGHTNESS = 0.04;

function percentile(hist: Uint32Array, total: number, q: number) {
  const target = q * total;
  let acc = 0;
  for (let i = 0; i < hist.length; i++) {
    if (acc + hist[i] >= target) {
      const within = hist[i] ? (target - acc) / hist[i] : 0.5;
      return (i + within) / hist.length;
    }
    acc += hist[i];
  }
  return 1;
}

/**
 * Measures one photo from its RGBA bytes (canvas getImageData). Returns five numbers.
 * The 1024-bin histogram used for the percentiles lives only inside this function.
 */
export function measure(data: Uint8ClampedArray | Uint8Array, width: number, height: number): Profile {
  const n = width * height;
  if (n === 0) throw new Error("Empty image");
  const hist = new Uint32Array(1024);
  let sum = 0, sumSq = 0, satSum = 0, satN = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    const y = luma(r, g, b);
    hist[Math.min(1023, Math.floor(y * 1024))]++;
    sum += y;
    sumSq += y * y;
    if (Math.max(r, g, b) > SAT_MIN_BRIGHTNESS) {
      satSum += hsvSaturation(r, g, b);
      satN++;
    }
  }
  const mean = sum / n;
  return round({
    p5: percentile(hist, n, 0.05),
    p50: percentile(hist, n, 0.5),
    p95: percentile(hist, n, 0.95),
    contrast: Math.sqrt(Math.max(0, sumSq / n - mean * mean)),
    saturation: satN ? satSum / satN : 0,
  });
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const round = (p: Profile): Profile => ({
  p5: r4(p.p5), p50: r4(p.p50), p95: r4(p.p95), contrast: r4(p.contrast), saturation: r4(p.saturation),
});

/** Averages the selects into one shoot profile. Every photo counts equally. */
export function averageProfiles(images: Profile[]): ShootProfile {
  if (images.length === 0) throw new Error("No selects to average");
  const avg = (k: keyof Profile) => images.reduce((a, p) => a + p[k], 0) / images.length;
  return {
    version: 2,
    count: images.length,
    average: round({ p5: avg("p5"), p50: avg("p50"), p95: avg("p95"), contrast: avg("contrast"), saturation: avg("saturation") }),
    images,
  };
}
