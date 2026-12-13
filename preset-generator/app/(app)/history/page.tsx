import Link from "next/link";
import DeleteButton from "@/components/DeleteButton";
import PresetPanel from "@/components/PresetPanel";
import XmpDownload from "@/components/XmpDownload";
import { createClient } from "@/lib/supabase/server";
import { formatDate, type GenerationRow, type StoredSliders } from "@/lib/db";

const isV2 = (s: GenerationRow["sliders"]): s is StoredSliders => s?.modelVersion === 2 || s?.modelVersion === 3 || s?.modelVersion === 4;

export default async function HistoryPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("generations")
    .select("id, look_id, shoot_stats, sliders, created_at, looks(name), xmps(id, file_path, lightroom_version, created_at)")
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (data ?? []) as unknown as GenerationRow[];

  return (
    <div>
      <h1 className="text-2xl font-semibold">History</h1>
      <p className="mt-1 text-sm text-muted">Every preset you downloaded, newest first, with the sliders that went in it.</p>
      {rows.length === 0 ? (
        <p className="mt-8 text-sm">Nothing yet. <Link href="/generate" className="underline">Make your first preset.</Link></p>
      ) : (
        <ul className="mt-6 space-y-4">
          {rows.map((g) => {
            const latest = [...g.xmps].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
            const name = g.sliders.presetName ?? `${g.looks?.name ?? "Preset"} preset`;
            const count = "count" in g.shoot_stats ? g.shoot_stats.count : undefined;
            return (
              <li key={g.id} className="rounded-2xl bg-white p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{name}</div>
                    <div className="text-sm text-muted">
                      {g.looks?.name ? `Reference: ${g.looks.name}` : "Look deleted"}
                      {count ? ` · ${count} selects` : ""} · {formatDate(g.created_at)}
                    </div>
                  </div>
                  <XmpDownload filePath={latest?.file_path} lightroomVersion={latest?.lightroom_version} name={name} values={g.sliders.values as Record<string, number>} />
                  <DeleteButton table="generations" id={g.id} confirmText="Delete this preset from history, with its stored file?" />
                </div>
                {isV2(g.sliders) ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-muted">What this preset does</summary>
                    <div className="mt-2"><PresetPanel sliders={g.sliders.computed} grade={g.sliders.modelVersion >= 3 ? g.sliders.grade : null} mix={g.sliders.modelVersion === 4 ? g.sliders.mix : null} off={new Set(g.sliders.off)} /></div>
                  </details>
                ) : (
                  <p className="mt-2 text-sm text-muted">Made with an earlier version of the Generator.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
