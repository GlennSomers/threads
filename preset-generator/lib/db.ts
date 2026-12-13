import type { LookStats, SliderResult } from "@/lib/analysis/types";

export type LookRow = { id: string; name: string; reference_stats: LookStats; created_at: string };
export type GenerationRow = {
  id: string;
  look_id: string | null;
  shoot_stats: LookStats;
  sliders: SliderResult & { presetName?: string };
  created_at: string;
  looks: { name: string } | null;
  xmps: { id: string; file_path: string; lightroom_version: string; created_at: string }[];
};

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
