import { LIGHTROOM_VERSION as V1_LR, TEMPLATE_VERSION as V1, renderV1 } from "./templates/v1.ts";
import { LIGHTROOM_VERSION as V2_LR, TEMPLATE_VERSION as V2, renderV2 } from "./templates/v2.ts";
import { LIGHTROOM_VERSION as V3_LR, TEMPLATE_VERSION as V3, renderV3 } from "./templates/v3.ts";
import { LIGHTROOM_VERSION as V4_LR, TEMPLATE_VERSION as V4, renderV4 } from "./templates/v4.ts";
import { BANDS, GRADE_CRS, SLIDER_KEYS, ZONES, mixCrs, type Grade, type MixAdjust, type Sliders } from "../preset/types.ts";

export const CURRENT_TEMPLATE = V4;

type Render = (o: { name: string; uuid: string; values: Record<string, number> }) => string;
const TEMPLATES: Record<string, { lightroomVersion: string; render: Render }> = {
  [V1]: { lightroomVersion: V1_LR, render: renderV1 },
  [V2]: { lightroomVersion: V2_LR, render: renderV2 as Render },
  [V3]: { lightroomVersion: V3_LR, render: renderV3 },
  [V4]: { lightroomVersion: V4_LR, render: renderV4 },
};

/**
 * What goes in the file, keyed by Camera Raw name. A slider or wheel in `off` is left out.
 * A wheel at saturation 0 is still written (hue 0, sat 0), as a slider at 0 is.
 * Color Mixer ranges are switched off as one (key "mix:Orange"). A range that wasn't in both
 * photos is written as 0, so an old edit's mixer doesn't linger under the preset.
 * mix null: the look or shoot was measured before the mixer, so no mixer keys at all.
 */
export const mixOffKey = (b: string) => `mix:${b}`;
export function presetValues(sliders: Sliders, grade: Grade | null, off: Set<string>, mix?: MixAdjust | null) {
  const values: Record<string, number> = {};
  for (const k of SLIDER_KEYS) if (!off.has(k)) values[k] = sliders[k];
  if (mix) {
    for (const b of BANDS) {
      if (off.has(mixOffKey(b))) continue;
      const a = mix[b] ?? { hue: 0, sat: 0, lum: 0 }, k = mixCrs(b);
      values[k.hue] = a.hue; values[k.sat] = a.sat; values[k.lum] = a.lum;
    }
  }
  if (grade) {
    for (const z of ZONES) {
      if (off.has(z)) continue;
      values[GRADE_CRS[z].hue] = grade[z].sat ? grade[z].hue : 0;
      values[GRADE_CRS[z].sat] = grade[z].sat;
    }
  }
  return values;
}

export function buildXmp(name: string, values: Record<string, number>, version = CURRENT_TEMPLATE) {
  const t = TEMPLATES[version];
  if (!t) throw new Error(`Unknown preset template ${version}`);
  // UUIDs in Lightroom presets are 32 upper-case hex digits.
  const uuid = crypto.randomUUID().replace(/-/g, "").toUpperCase();
  return { xml: t.render({ name, uuid, values }), lightroomVersion: t.lightroomVersion, template: version };
}

/** The template version recorded inside a stored lightroom_version string. */
export function templateFromLightroomVersion(lr: string) {
  return lr.match(/template (v\d+)/)?.[1] ?? CURRENT_TEMPLATE;
}

export function presetFileName(name: string) {
  const base = name.trim().replace(/[^\w\- ]+/g, "").replace(/\s+/g, "-").slice(0, 60) || "preset";
  return `${base}.xmp`;
}
