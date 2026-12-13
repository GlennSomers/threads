import Link from "next/link";
import DeleteButton from "@/components/DeleteButton";
import SliderList from "@/components/SliderList";
import XmpDownload from "@/components/XmpDownload";
import { createClient } from "@/lib/supabase/server";
import { formatDate, type GenerationRow } from "@/lib/db";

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
      <p className="mt-1 text-sm text-muted">Every set of sliders you worked out, newest first.</p>
      {rows.length === 0 ? (
        <p className="mt-8 text-sm">Nothing yet. <Link href="/generate" className="underline">Make your first preset.</Link></p>
      ) : (
        <ul className="mt-6 space-y-4">
          {rows.map((g) => {
            const latest = [...g.xmps].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
            const name = g.sliders.presetName ?? `${g.looks?.name ?? "Preset"} preset`;
            return (
              <li key={g.id} className="rounded-2xl bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{name}</div>
                    <div className="text-sm text-muted">
                      {g.looks?.name ? `Look: ${g.looks.name}` : "Look deleted"} · {g.shoot_stats.imageCount} select
                      {g.shoot_stats.imageCount === 1 ? "" : "s"} · {formatDate(g.created_at)}
                      {latest ? ` · ${g.xmps.length} download${g.xmps.length === 1 ? "" : "s"}` : ""}
                    </div>
                  </div>
                  <XmpDownload filePath={latest?.file_path} lightroomVersion={latest?.lightroom_version} name={name} values={g.sliders.values} />
                  <DeleteButton table="generations" id={g.id} confirmText="Delete this generation and its preset files?" />
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-muted">Sliders</summary>
                  <div className="mt-2"><SliderList notes={g.sliders.notes} /></div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
