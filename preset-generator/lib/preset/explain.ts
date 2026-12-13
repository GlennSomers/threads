import { BAND_CENTRE, BANDS, SLIDER_KEYS, ZONES, type Band, type Grade, type MixAdjust, type SliderKey, type Sliders, type Zone } from "./types.ts";

export const LABELS: Record<SliderKey, string> = {
  Exposure2012: "Exposure",
  Contrast2012: "Contrast",
  Highlights2012: "Highlights",
  Shadows2012: "Shadows",
  Whites2012: "Whites",
  Blacks2012: "Blacks",
  Vibrance: "Vibrance",
  Saturation: "Saturation",
};

// What each slider does, by direction.
const UP: Record<SliderKey, string> = {
  Exposure2012: "brightens the whole photo",
  Contrast2012: "pushes the darks and brights apart",
  Highlights2012: "lifts the bright areas",
  Shadows2012: "lifts the dark areas",
  Whites2012: "raises the brightest points",
  Blacks2012: "lifts the deepest blacks toward grey",
  Vibrance: "strengthens the muted colours",
  Saturation: "strengthens every colour",
};
const DOWN: Record<SliderKey, string> = {
  Exposure2012: "darkens the whole photo",
  Contrast2012: "pulls the darks and brights together",
  Highlights2012: "pulls down the bright areas",
  Shadows2012: "deepens the dark areas",
  Whites2012: "lowers the brightest points",
  Blacks2012: "deepens the blacks",
  Vibrance: "softens the muted colours",
  Saturation: "softens every colour",
};

function amount(key: SliderKey, v: number) {
  const a = Math.abs(v);
  if (key === "Exposure2012") return a < 0.34 ? "a little" : a < 1 ? "" : "a lot";
  return a < 20 ? "a little" : a < 50 ? "" : "a lot";
}

/** The value as Lightroom shows it: +0.35 for Exposure, +18 for the rest. */
export function formatValue(key: SliderKey, v: number) {
  if (key === "Exposure2012") return v === 0 ? "0.00" : (v > 0 ? "+" : "") + v.toFixed(2);
  return v === 0 ? "0" : (v > 0 ? "+" : "") + Math.round(v);
}

export type PanelRow = { key: SliderKey; label: string; value: number; display: string; text: string };

/** One row per slider, in Lightroom's order: "Shadows +18: lifts the dark areas a little". */
export function panelRows(s: Sliders): PanelRow[] {
  return SLIDER_KEYS.map((key) => {
    const v = s[key];
    const display = formatValue(key, v);
    const what = v === 0 ? "no change, the shoot already matches here" : [v > 0 ? UP[key] : DOWN[key], amount(key, v)].filter(Boolean).join(" ");
    const unit = key === "Exposure2012" && v !== 0 ? " stops" : "";
    return { key, label: LABELS[key], value: v, display: display + unit, text: `${LABELS[key]} ${display}${unit}: ${what}` };
  });
}

// ---------------------------------------------------------------------------
// Color Grading
// ---------------------------------------------------------------------------

export const ZONE_LABELS: Record<Zone, string> = { shadows: "Shadows colour", midtones: "Midtones colour", highlights: "Highlights colour" };
const ZONE_AREA: Record<Zone, string> = { shadows: "the dark areas", midtones: "the middle tones", highlights: "the bright areas" };

/** A plain name for a hue on Lightroom's wheel. */
export function hueName(hue: number) {
  const h = ((hue % 360) + 360) % 360;
  const names: [number, string][] = [
    [15, "red"], [45, "orange"], [70, "yellow"], [150, "green"], [200, "teal"],
    [255, "blue"], [290, "purple"], [340, "magenta"], [360, "red"],
  ];
  return names.find(([end]) => h < end)![1];
}

/** Lightroom shows Color Grading as hue and saturation: "Hue 32, Sat 14". */
export const formatGrade = (g: { hue: number; sat: number }) => (g.sat ? `Hue ${g.hue}, Sat ${g.sat}` : "Sat 0");

export type GradeRow = { key: Zone; label: string; display: string; text: string; hue: number; sat: number };

/** One row per wheel: "Highlights colour Hue 32, Sat 14: tints the bright areas orange a little". */
export function gradeRows(g: Grade): GradeRow[] {
  return ZONES.map((z) => {
    const { hue, sat } = g[z];
    const what = sat === 0
      ? "no change, the shoot's colour already matches here"
      : [`tints ${ZONE_AREA[z]} ${hueName(hue)}`, sat < 15 ? "a little" : sat < 35 ? "" : "a lot"].filter(Boolean).join(" ");
    const display = formatGrade(g[z]);
    return { key: z, label: ZONE_LABELS[z], display, text: `${ZONE_LABELS[z]} ${display}: ${what}`, hue, sat };
  });
}

/** A measured tint in words, for the numbers table: "orange 3%", "neutral", or "n/a" where too few pixels sit at that tone. */
export function castText(c: { x: number; y: number } | null) {
  if (!c) return "n/a";
  const len = Math.hypot(c.x, c.y);
  if (len < 0.005) return "neutral";
  const hue = ((Math.atan2(c.y, c.x) * 180) / Math.PI + 360) % 360;
  return `${hueName(hue)} ${Math.max(1, Math.round(len * 100))}%`;
}

// ---------------------------------------------------------------------------
// Color Mixer
// ---------------------------------------------------------------------------

const PLURAL: Record<Band, string> = {
  Red: "reds", Orange: "oranges", Yellow: "yellows", Green: "greens", Aqua: "aquas", Blue: "blues", Purple: "purples", Magenta: "magentas",
};
const signed = (v: number) => (v > 0 ? "+" : "") + v;

/** The neighbouring range a hue turn moves toward: + turns toward the next range round the wheel. */
const toward = (b: Band, up: boolean) => {
  const i = BANDS.indexOf(b), n = BANDS.length;
  return PLURAL[BANDS[(i + (up ? 1 : n - 1)) % n]].slice(0, -1);
};

export type MixRow = { key: Band; label: string; display: string; text: string; hue: number; measured: boolean };

/**
 * One row per Color Mixer range: "Oranges H +10, S -12, L +5: turns them toward yellow, mutes them a
 * little, brightens them a little". A range not in both photos: "not in both photos, left at 0".
 */
export function mixRows(mix: MixAdjust): MixRow[] {
  return BANDS.map((b) => {
    const a = mix[b];
    const label = PLURAL[b][0].toUpperCase() + PLURAL[b].slice(1);
    if (!a) return { key: b, label, display: "0, 0, 0", text: `${label} 0, 0, 0: not in both photos, so left at 0`, hue: BAND_CENTRE[b], measured: false };
    const little = (v: number) => (Math.abs(v) < 20 ? " a little" : "");
    const parts = [
      a.hue && `turns them toward ${toward(b, a.hue > 0)}${little(a.hue)}`,
      a.sat && `${a.sat > 0 ? "strengthens" : "mutes"} them${little(a.sat)}`,
      a.lum && `${a.lum > 0 ? "brightens" : "darkens"} them${little(a.lum)}`,
    ].filter(Boolean);
    const display = `${signed(a.hue)}, ${signed(a.sat)}, ${signed(a.lum)}`;
    const what = parts.length ? parts.join(", ") : "no change, the shoot already matches here";
    return { key: b, label, display, text: `${label} ${display}: ${what}`, hue: BAND_CENTRE[b], measured: true };
  });
}
