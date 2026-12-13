import type { LookProfile, ShootProfile, Sliders } from "@/lib/preset/types";

/** What a generation stores in `sliders`. `values` is what went in the file: switched-off sliders are left out. */
export type StoredSliders = {
  modelVersion: 2;
  computed: Sliders;
  values: Partial<Sliders>;
  off: string[];
  presetName: string;
};

// Rows made before the five-number model (version 1) are still listed, but can't be reused.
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

export const isV2Look = (s: LookRow["reference_stats"]): s is LookProfile => s?.version === 2;

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
