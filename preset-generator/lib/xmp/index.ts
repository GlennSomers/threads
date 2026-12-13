import { LIGHTROOM_VERSION as V1_LR, TEMPLATE_VERSION as V1, renderV1 } from "./templates/v1.ts";

export const CURRENT_TEMPLATE = V1;

const TEMPLATES: Record<string, { lightroomVersion: string; render: typeof renderV1 }> = {
  [V1]: { lightroomVersion: V1_LR, render: renderV1 },
};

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
