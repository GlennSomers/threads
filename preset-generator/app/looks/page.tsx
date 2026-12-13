import Link from "next/link";
import DeleteButton from "@/components/DeleteButton";
import { quantile } from "@/lib/analysis/color";
import { createClient } from "@/lib/supabase/server";
import { formatDate, type LookRow } from "@/lib/db";

function Swatch({ stats }: { stats: LookRow["reference_stats"] }) {
  const z = stats.zones;
  const css = (c: { r: number; g: number; b: number }) => `rgb(${c.r * 255} ${c.g * 255} ${c.b * 255})`;
  return (
    <div className="flex h-8 w-24 overflow-hidden rounded-md border border-line" aria-hidden>
      <div className="flex-1" style={{ background: css(z.shadows) }} />
      <div className="flex-1" style={{ background: css(z.mids) }} />
      <div className="flex-1" style={{ background: css(z.highlights) }} />
    </div>
  );
}

export default async function LooksPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("looks").select("id, name, reference_stats, created_at").order("created_at", { ascending: false });
  const looks = (data ?? []) as LookRow[];

  return (
    <div>
      <h1 className="text-2xl font-semibold">Looks</h1>
      <p className="mt-1 text-sm text-muted">Each look holds the numbers measured from its reference photos. The photos themselves were never stored.</p>
      {looks.length === 0 ? (
        <p className="mt-8 text-sm">No looks yet. <Link href="/generate" className="underline">Make one from reference photos.</Link></p>
      ) : (
        <ul className="mt-6 divide-y divide-line rounded-2xl bg-white shadow-sm">
          {looks.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-4 p-4">
              <Swatch stats={l.reference_stats} />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{l.name}</div>
                <div className="text-sm text-muted">
                  {l.reference_stats.imageCount} reference photo{l.reference_stats.imageCount === 1 ? "" : "s"} · middle brightness{" "}
                  {Math.round(quantile(l.reference_stats.lumHist, 0.5) * 100)}% · {formatDate(l.created_at)}
                </div>
              </div>
              <Link href={`/generate?look=${l.id}`} className="rounded-lg bg-ink px-3 py-1.5 text-sm text-white">Use</Link>
              <DeleteButton table="looks" id={l.id} confirmText={`Delete the look "${l.name}"? Its past generations stay in history.`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
