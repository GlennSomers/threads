import { SLIDER_KEYS, type SliderKey, type Sliders } from "./types.ts";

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
