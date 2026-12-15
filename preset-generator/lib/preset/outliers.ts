import { castAt, ZONE_CENTRE } from "./sliders.ts";
import type { Profile } from "./types.ts";

/**
 * Spots a photo that is very different from the others in its set. A preset is one fixed set
 * of numbers worked out for the average of the set, so a photo far from that average gets a
 * preset that doesn't suit it: a grey photo among colourful ones ends up greyer.
 *
 * Each photo is compared with the average of the OTHER photos in the set (so it can't pull the
 * average toward itself) on four numbers, each with the gap that counts as "very different":
 *   colour strength: a ratio of 0.65 or less, or 1.5 or more
 *   middle tone: 0.15 apart (15% of the brightness scale)
 *   contrast: a ratio of 0.65 or less, or 1.5 or more
 *   tint of the middle tones: 0.08 apart (see castAt)
 * The biggest gap, measured against its own limit, names the difference.
 * Needs at least three photos: with two, each is as far from the other.
 */
export const OUTLIER_MIN_PHOTOS = 3;
const RATIO = Math.log(1 / 0.65);
const TONE = 0.15;
const TINT = 0.08;

export type Difference = "duller" | "more colourful" | "darker" | "brighter" | "flatter" | "punchier" | "a different colour";
export type Outlier = { difference: Difference; score: number };

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;

/** For each photo, how it stands out from the rest of the set, or null when it fits. */
export function findOutliers(images: Profile[]): (Outlier | null)[] {
  if (images.length < OUTLIER_MIN_PHOTOS) return images.map(() => null);
  return images.map((p, i) => {
    const rest = images.filter((_, j) => j !== i);
    const gaps: Outlier[] = [];
    const sat = mean(rest.map((q) => q.saturation));
    if (sat > 0.02 && p.saturation > 0.005) {
      const r = Math.log(p.saturation / sat);
      gaps.push({ difference: r < 0 ? "duller" : "more colourful", score: Math.abs(r) / RATIO });
    }
    const mid = p.p50 - mean(rest.map((q) => q.p50));
    gaps.push({ difference: mid < 0 ? "darker" : "brighter", score: Math.abs(mid) / TONE });
    const con = mean(rest.map((q) => q.contrast));
    if (con > 0.01 && p.contrast > 0.005) {
      const r = Math.log(p.contrast / con);
      gaps.push({ difference: r < 0 ? "flatter" : "punchier", score: Math.abs(r) / RATIO });
    }
    const t = p.cast && castAt(p.cast, ZONE_CENTRE.midtones);
    const ts = rest.map((q) => q.cast && castAt(q.cast, ZONE_CENTRE.midtones)).filter((x) => !!x);
    if (t && ts.length === rest.length) {
      const d = Math.hypot(t.x - mean(ts.map((x) => x!.x)), t.y - mean(ts.map((x) => x!.y)));
      gaps.push({ difference: "a different colour", score: d / TINT });
    }
    const worst = gaps.sort((a, b) => b.score - a.score)[0];
    return worst && worst.score >= 1 ? { ...worst, score: Math.round(worst.score * 100) / 100 } : null;
  });
}

/** The warning under a photo. `kind` is what the set is: "selects" or "references". */
export function outlierText(o: Outlier, kind: "selects" | "references") {
  const what = o.difference === "a different colour" ? "A different colour from" : `Much ${o.difference} than`;
  return kind === "selects"
    ? `${what} the other selects, so the preset won't suit it. Leave it out, or make a separate preset for it.`
    : `${what} the other references, so the look will be a blend. Leave it out if it isn't the look you want.`;
}
