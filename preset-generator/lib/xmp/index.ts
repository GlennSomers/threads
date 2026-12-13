import { LIGHTROOM_VERSION as V1_LR, TEMPLATE_VERSION as V1, renderV1 } from "./templates/v1.ts";
import { LIGHTROOM_VERSION as V2_LR, TEMPLATE_VERSION as V2, renderV2 } from "./templates/v2.ts";
import { LIGHTROOM_VERSION as V3_LR, TEMPLATE_VERSION as V3, renderV3 } from "./templates/v3.ts";
import { GRADE_CRS, SLIDER_KEYS, ZONES, type Grade, type Sliders } from "../preset/types.ts";

export const CURRENT_TEMPLATE = V3;

type Render = (o: { name: string; uuid: string; values: Record<string, number> }) => string;
const TEMPLATES: Record<string, { lightroomVersion: string; render: Render }> = {
  [V1]: { lightroomVersion: V1_LR, render: renderV1 },
  [V2]: { lightroomVersion: V2_LR, render: renderV2 as Render },
  [V3]: { lightroomVersion: V3_LR, render: renderV3 },
};

/**
 * What goes in the file, keyed by Camera Raw name. A slider or wheel in `off` is left out.
 * A wheel at saturation 0 is still written (hue 0, sat 0), as a slider at 0 is.
 */
export function presetValues(sliders: Sliders, grade: Grade | null, off: Set<string>) {
  const values: Record<string, number> = {};
  for (const k of SLIDER_KEYS) if (!off.has(k)) values[k] = sliders[k];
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
