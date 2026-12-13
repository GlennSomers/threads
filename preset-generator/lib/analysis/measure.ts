import { bandWeights, luma, rgbToHsv } from "./color.ts";

const normalise = (h: number[]) => {
  const t = h.reduce((a, b) => a + b, 0) || 1;
  return h.map((c) => c / t);
};
import type { BandStats, CameraInfo, ImageStats, LookStats, ZoneStats } from "./types.ts";

/** Box blur of a single-channel image using a summed-area table. */
export function boxBlur(src: Float32Array, w: number, h: number, radius: number) {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const sum = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      out[y * w + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

export const blurRadius = (w: number, h: number) => Math.max(2, Math.round(Math.max(w, h) / 40));

/** Measures one image. `data` is RGBA bytes, as from canvas getImageData. */
export function measure(data: Uint8ClampedArray, w: number, h: number): ImageStats {
  const n = w * h;
  const lumHist = new Array(256).fill(0);
  const satHist = new Array(64).fill(0);
  const band = Array.from({ length: 8 }, () => ({ w: 0, sat: 0, lum: 0, hx: 0, hy: 0 }));
  const zone = { shadows: [0, 0, 0, 0], mids: [0, 0, 0, 0], highlights: [0, 0, 0, 0] };
  const Y = new Float32Array(n);
  const bw = new Array(8).fill(0);
  const centreHist = new Array(64).fill(0), edgeHist = new Array(64).fill(0);
  const cx = (w - 1) / 2, cy = (h - 1) / 2, maxR = Math.hypot(cx, cy) || 1;

  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    const y = luma(r, g, b);
    Y[i] = y;
    lumHist[Math.min(255, Math.floor(y * 256))]++;
    const [hue, s] = rgbToHsv(r, g, b);
    if (Math.max(r, g, b) > 0.05) satHist[Math.min(63, Math.floor(s * 64))]++;

    if (s > 0.15 && y > 0.08 && y < 0.95) {
      bandWeights(hue, bw);
      const rad = (hue * Math.PI) / 180;
      for (let k = 0; k < 8; k++) {
        if (bw[k] === 0) continue;
        const t = band[k];
        t.w += bw[k];
        t.sat += bw[k] * s;
        t.lum += bw[k] * y;
        t.hx += bw[k] * Math.cos(rad);
        t.hy += bw[k] * Math.sin(rad);
      }
    }

    const z = y < 0.3 ? zone.shadows : y < 0.7 ? zone.mids : zone.highlights;
    z[0] += r; z[1] += g; z[2] += b; z[3]++;

    const px = i % w, py = (i - px) / w;
    const rr = Math.hypot(px - cx, py - cy) / maxR;
    const bin = Math.min(63, Math.floor(y * 64));
    if (rr < 0.35) centreHist[bin]++;
    else if (rr > 0.75) edgeHist[bin]++;
  }

  const blurred = boxBlur(Y, w, h, blurRadius(w, h));
  let lc = 0;
  for (let i = 0; i < n; i++) lc += Math.abs(Y[i] - blurred[i]);

  const satTotal = satHist.reduce((a, b) => a + b, 0) || 1;
  const bands: BandStats[] = band.map((t) => ({
    weight: t.w / n,
    sat: t.w ? t.sat / t.w : 0,
    lum: t.w ? t.lum / t.w : 0,
    hue: t.w ? ((Math.atan2(t.hy, t.hx) * 180) / Math.PI + 360) % 360 : 0,
  }));
  const toZone = (z: number[]): ZoneStats =>
    z[3] ? { r: z[0] / z[3], g: z[1] / z[3], b: z[2] / z[3], weight: z[3] / n } : { r: 0, g: 0, b: 0, weight: 0 };

  return {
    lumHist: lumHist.map((c) => c / n),
    satHist: satHist.map((c) => c / satTotal),
    bands,
    zones: { shadows: toZone(zone.shadows), mids: toZone(zone.mids), highlights: toZone(zone.highlights) },
    centreHist: normalise(centreHist),
    edgeHist: normalise(edgeHist),
    localContrast: lc / n,
  };
}

const round = (x: number, d = 5) => Math.round(x * 10 ** d) / 10 ** d;

/** Pools several images into one set of stats. Every image counts equally. */
export function aggregate(images: ImageStats[], cameras: CameraInfo[] = []): LookStats {
  if (images.length === 0) throw new Error("No images to aggregate");
  const k = images.length;
  const sumArr = (pick: (s: ImageStats) => number[]) =>
    pick(images[0]).map((_, i) => round(images.reduce((a, s) => a + pick(s)[i], 0) / k));

  const bands: BandStats[] = images[0].bands.map((_, i) => {
    let w = 0, sat = 0, lum = 0, hx = 0, hy = 0;
    for (const s of images) {
      const b = s.bands[i];
      w += b.weight;
      sat += b.weight * b.sat;
      lum += b.weight * b.lum;
      hx += b.weight * Math.cos((b.hue * Math.PI) / 180);
      hy += b.weight * Math.sin((b.hue * Math.PI) / 180);
    }
    return {
      weight: round(w / k),
      sat: round(w ? sat / w : 0),
      lum: round(w ? lum / w : 0),
      hue: round(w ? ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360 : 0, 2),
    };
  });

  const zoneOf = (key: "shadows" | "mids" | "highlights"): ZoneStats => {
    let r = 0, g = 0, b = 0, w = 0;
    for (const s of images) {
      const z = s.zones[key];
      r += z.r * z.weight; g += z.g * z.weight; b += z.b * z.weight; w += z.weight;
    }
    return w ? { r: round(r / w), g: round(g / w), b: round(b / w), weight: round(w / k) } : { r: 0, g: 0, b: 0, weight: 0 };
  };

  return {
    version: 1,
    imageCount: k,
    cameras,
    lumHist: sumArr((s) => s.lumHist),
    satHist: sumArr((s) => s.satHist),
    bands,
    zones: { shadows: zoneOf("shadows"), mids: zoneOf("mids"), highlights: zoneOf("highlights") },
    centreHist: sumArr((s) => s.centreHist),
    edgeHist: sumArr((s) => s.edgeHist),
    localContrast: round(images.reduce((a, s) => a + s.localContrast, 0) / k),
  };
}
