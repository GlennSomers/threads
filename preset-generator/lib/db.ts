import type { Grade, LookProfile, ShootProfile, Sliders } from "@/lib/preset/types";

/**
 * What a generation stores in `sliders`. `values` is what went in the file, by Camera Raw name:
 * switched-off sliders and wheels are left out. Version 3 adds Color Grading (`grade`, null when
 * the reference or shoot had no colour measured).
 */
export type StoredSliders = {
  modelVersion: 2 | 3;
  computed: Sliders;
  grade?: Grade | null;
  values: Record<string, number>;
  off: string[];
  presetName: string;
};

// Rows made before the five-number model (version 1) are still listed, but can't be reused.
// Version 2 looks have tone and colour strength but no tint: they still work, without Color Grading.
export type LookRow = { id: string; name: string; reference_stats: LookProfile | { version?: 1 }; created_at: string };
export type GenerationRow = {
  id: string;
  look_id: string | null;
  shoot_stats: ShootProfile | { version?: 1 };
  sliders: StoredSliders | { modelVersion?: 1; values: Record<string, number>; presetName?: string };
  created_at: string;
  looks: { name: string } | null;
  xmps: { id: string; file_path: string; lightroom_version: string; created_at: string }[];
};

export const isUsableLook = (s: LookRow["reference_stats"]): s is LookProfile => s?.version === 2 || s?.version === 3;

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
