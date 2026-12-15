import { bandWeights, chroma, hsvHue } from "./sliders.ts";
import { BANDS, TINT_BINS, type Cast, type Mix, type ModelVersion, type Profile, type ShootProfile } from "./types.ts";

/** Rec. 709 luma on sRGB-encoded values, 0..1. */
export const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** HSV saturation, 0..1. */
export function hsvSaturation(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  return max > 0 ? (max - Math.min(r, g, b)) / max : 0;
}

// Near-black pixels have unstable saturation (sensor noise swings it 0..1), so they are skipped.
const SAT_MIN_BRIGHTNESS = 0.04;
// A pixel counts toward a Color Mixer range only if it has some colour: below this HSV
// saturation, or this brightness, its hue is mostly noise. Above it, each pixel counts in
// proportion to its saturation, so a muted pixel fades out smoothly instead of dropping out.
export const MIX_MIN_SAT = 0.05;
export const MIX_MIN_BRIGHTNESS = 0.1;
const inMix = (r: number, g: number, b: number) => Math.max(r, g, b) > MIX_MIN_BRIGHTNESS && hsvSaturation(r, g, b) >= MIX_MIN_SAT;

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

// A frame row or column is flat (every channel within FLAT of its mean), near pure white or
// near pure black, and the same colour as the outermost line of its side (within SAME).
const FLAT = 6 / 255;
const SAME = 0.75 / 255;
const FRAME_LIGHT = 0.95, FRAME_DARK = 0.03;
// Never trim more than this share of the width or height from one side.
const MAX_TRIM = 0.2;

/**
 * Finds a white or black frame around the photo (an export border, or letterbox bars in a
 * screenshot) so it isn't measured as part of the picture. Returns the box inside it.
 * A frame counts as huge, perfectly grey highlights (or blacks): it pushes Highlights and
 * Whites and hides the photo's real tint.
 */
export function innerBox(data: Uint8ClampedArray | Uint8Array, width: number, height: number) {
  const lineColour = (x0: number, y0: number, dx: number, dy: number, n: number) => {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const k = ((y0 + i * dy) * width + (x0 + i * dx)) * 4;
      r += data[k]; g += data[k + 1]; b += data[k + 2];
    }
    r /= n * 255; g /= n * 255; b /= n * 255;
    return [r, g, b];
  };
  // Is this line part of a frame whose outermost line has colour `edge`?
  const isFrame = (x0: number, y0: number, dx: number, dy: number, n: number, edge: number[]) => {
    const [r, g, b] = lineColour(x0, y0, dx, dy, n);
    if (Math.abs(r - edge[0]) > SAME || Math.abs(g - edge[1]) > SAME || Math.abs(b - edge[2]) > SAME) return false;
    const light = Math.min(r, g, b) > FRAME_LIGHT, dark = Math.max(r, g, b) < FRAME_DARK;
    if (!light && !dark) return false;
    for (let i = 0; i < n; i++) {
      const k = ((y0 + i * dy) * width + (x0 + i * dx)) * 4;
      if (Math.abs(data[k] / 255 - r) > FLAT || Math.abs(data[k + 1] / 255 - g) > FLAT || Math.abs(data[k + 2] / 255 - b) > FLAT) return false;
    }
    return true;
  };
  const maxX = Math.floor(width * MAX_TRIM), maxY = Math.floor(height * MAX_TRIM);
  let top = 0, bottom = height, left = 0, right = width;
  const topEdge = lineColour(0, 0, 1, 0, width), bottomEdge = lineColour(0, height - 1, 1, 0, width);
  while (top < maxY && isFrame(0, top, 1, 0, width, topEdge)) top++;
  while (height - bottom < maxY && isFrame(0, bottom - 1, 1, 0, width, bottomEdge)) bottom--;
  const leftEdge = lineColour(0, top, 0, 1, bottom - top), rightEdge = lineColour(width - 1, top, 0, 1, bottom - top);
  while (left < maxX && isFrame(left, top, 0, 1, bottom - top, leftEdge)) left++;
  while (width - right < maxX && isFrame(right - 1, top, 0, 1, bottom - top, rightEdge)) right--;
  return { left, top, right, bottom };
}

/**
 * Measures one photo from its RGBA bytes (canvas getImageData). Returns five numbers and the
 * average tint at ten brightness levels. The 1024-bin histogram used for the percentiles
 * lives only inside this function.
 *
 * Tint at a level: the average tint (see chroma() in sliders.ts) of every pixel whose
 * luminance falls in it. Near-black pixels are skipped, as for saturation.
 * Colour ranges: every pixel with some colour (MIX_MIN_SAT) counts toward the one or two
 * Color Mixer ranges its hue sits between (bandWeights), weighted by its saturation, with its
 * hue, saturation and luminance.
 * A white or black frame around the photo is left out (innerBox).
 */
export function measure(data: Uint8ClampedArray | Uint8Array, width: number, height: number): Profile {
  if (width * height === 0) throw new Error("Empty image");
  const box = innerBox(data, width, height);
  const n = (box.right - box.left) * (box.bottom - box.top);
  const boxW = box.right - box.left;
  const at = (i: number) => ((box.top + Math.floor(i / boxW)) * width + box.left + (i % boxW)) * 4;

  // Pass 1: the brightness histogram (for the percentiles), the mean and the spread.
  const nb = BANDS.length;
  const hist = new Uint32Array(1024);
  let sum = 0, sumSq = 0;
  for (let i = 0; i < n; i++) {
    const k = at(i);
    const y = luma(data[k] / 255, data[k + 1] / 255, data[k + 2] / 255);
    hist[Math.min(1023, Math.floor(y * 1024))]++;
    sum += y;
    sumSq += y * y;
  }

  // Pass 2: colour.
  let satSum = 0, satN = 0;
  const cn = new Array(TINT_BINS).fill(0), cx = new Array(TINT_BINS).fill(0), cy = new Array(TINT_BINS).fill(0);
  const mw = new Array(nb).fill(0), mh = new Array(nb).fill(0), ms = new Array(nb).fill(0), ml = new Array(nb).fill(0);
  const mo = new Array(nb).fill(0);
  for (let i = 0; i < n; i++) {
    const k = at(i);
    const r = data[k] / 255, g = data[k + 1] / 255, b = data[k + 2] / 255;
    if (Math.max(r, g, b) <= SAT_MIN_BRIGHTNESS) continue;
    const y = luma(r, g, b);
    const sat = hsvSaturation(r, g, b);
    satSum += sat;
    satN++;
    const bin = Math.min(TINT_BINS - 1, Math.floor(y * TINT_BINS));
    const c = chroma(r, g, b);
    cn[bin]++; cx[bin] += c.x; cy[bin] += c.y;
    if (inMix(r, g, b)) {
      const pair = bandWeights(hsvHue(r, g, b));
      for (const { band, weight, offset } of pair) {
        const w = weight * sat;
        mw[band] += w; mh[band] += w * offset; ms[band] += w * sat; ml[band] += w * y;
      }
      mo[pair[0].band] += pair[0].weight * pair[1].weight * sat;
    }
  }
  const mean = sum / n;
  const per = (a: number[]) => a.map((v, i) => (mw[i] ? v / mw[i] : 0));
  return round({
    p5: percentile(hist, n, 0.05),
    p50: percentile(hist, n, 0.5),
    p95: percentile(hist, n, 0.95),
    contrast: Math.sqrt(Math.max(0, sumSq / n - mean * mean)),
    saturation: satN ? satSum / satN : 0,
    cast: { x: cx.map((v, i) => (cn[i] ? v / cn[i] : 0)), y: cy.map((v, i) => (cn[i] ? v / cn[i] : 0)), cover: cn.map((v) => v / n) },
    mix: { cover: mw.map((w) => w / n), hue: per(mh), sat: per(ms), lum: per(ml), overlap: mo.map((v) => v / n) },
  });
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const round = (p: Profile): Profile => ({
  p5: r4(p.p5), p50: r4(p.p50), p95: r4(p.p95), contrast: r4(p.contrast), saturation: r4(p.saturation),
  ...(p.cast && { cast: { x: p.cast.x.map(r4), y: p.cast.y.map(r4), cover: p.cast.cover.map(r4) } }),
  ...(p.mix && { mix: { cover: p.mix.cover.map(r4), hue: p.mix.hue.map((h) => Math.round(h * 100) / 100), sat: p.mix.sat.map(r4), lum: p.mix.lum.map(r4), overlap: p.mix.overlap.map(r4) } }),
});

/** Averages the tint at each level, each photo weighted by how many of its pixels sit there. */
function averageCast(images: Profile[]): Cast | undefined {
  if (!images.every((p) => p.cast)) return undefined;
  const out: Cast = { x: [], y: [], cover: [] };
  for (let i = 0; i < TINT_BINS; i++) {
    const cover = images.reduce((a, p) => a + p.cast!.cover[i], 0);
    out.x.push(cover ? images.reduce((a, p) => a + p.cast!.x[i] * p.cast!.cover[i], 0) / cover : 0);
    out.y.push(cover ? images.reduce((a, p) => a + p.cast!.y[i] * p.cast!.cover[i], 0) / cover : 0);
    out.cover.push(cover / images.length);
  }
  return out;
}

/** Averages each colour range, each photo weighted by how much of it is in that range. */
function averageMix(images: Profile[]): Mix | undefined {
  if (!images.every((p) => p.mix)) return undefined;
  const out: Mix = { cover: [], hue: [], sat: [], lum: [], overlap: [] };
  for (let i = 0; i < BANDS.length; i++) {
    const cover = images.reduce((a, p) => a + p.mix!.cover[i], 0);
    const avg = (k: "hue" | "sat" | "lum") => (cover ? images.reduce((a, p) => a + p.mix![k][i] * p.mix!.cover[i], 0) / cover : 0);
    out.cover.push(cover / images.length);
    out.hue.push(avg("hue")); out.sat.push(avg("sat")); out.lum.push(avg("lum"));
    out.overlap.push(images.reduce((a, p) => a + p.mix!.overlap[i], 0) / images.length);
  }
  return out;
}

/** The model version a set of photos supports: the lowest any of them has. */
export const profileVersion = (images: Profile[]): ModelVersion =>
  images.every((p) => p.mix) ? 4 : images.every((p) => p.cast) ? 3 : 2;

/**
 * Averages several photos (the selects, or the references) into one profile.
 * Every photo counts equally for tone and colour strength.
 */
export function averageProfiles(images: Profile[]): ShootProfile {
  if (images.length === 0) throw new Error("No photos to average");
  const avg = (k: "p5" | "p50" | "p95" | "contrast" | "saturation") => images.reduce((a, p) => a + p[k], 0) / images.length;
  return {
    version: profileVersion(images),
    count: images.length,
    average: round({
      p5: avg("p5"), p50: avg("p50"), p95: avg("p95"), contrast: avg("contrast"), saturation: avg("saturation"),
      cast: averageCast(images),
      mix: averageMix(images),
    }),
    images,
  };
}
