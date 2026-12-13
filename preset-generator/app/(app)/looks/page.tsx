import Link from "next/link";
import DeleteButton from "@/components/DeleteButton";
import { createClient } from "@/lib/supabase/server";
import { formatDate, isUsableLook, type LookRow } from "@/lib/db";
import { castText } from "@/lib/preset/explain";
import { castAt, tintToRgb, ZONE_CENTRE } from "@/lib/preset/sliders";
import { ZONES, type Tint } from "@/lib/preset/types";

const pct = (x: number) => `${Math.round(x * 100)}%`;

// A swatch of the zone's tone, tinted with the zone's measured tint (grey if none was measured).
function swatch(v: number, c?: Tint | null) {
  const [dr, dg, db] = c ? tintToRgb(c.x, c.y) : [0, 0, 0];
  const ch = (d: number) => Math.round(Math.min(1, Math.max(0, v + d)) * 255);
  return `rgb(${ch(dr)} ${ch(dg)} ${ch(db)})`;
}

export default async function LooksPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("looks").select("id, name, reference_stats, created_at").order("created_at", { ascending: false });
  const looks = (data ?? []) as LookRow[];

  return (
    <div>
      <h1 className="text-2xl font-semibold">Looks</h1>
      <p className="mt-1 text-sm text-muted">Each look is a few numbers measured from your reference photos: their tones, colour strength, the tint of their darks, middles and brights, and each colour. The photo itself was never uploaded.</p>
      {looks.length === 0 ? (
        <p className="mt-8 text-sm">No looks yet. A look is saved when you download a preset. <Link href="/generate" className="underline">Make one.</Link></p>
      ) : (
        <ul className="mt-6 divide-y divide-line rounded-2xl bg-white">
          {looks.map((l) => {
            const s = l.reference_stats;
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-4 p-4">
                {isUsableLook(s) ? (
                  <div className="flex h-8 w-24 overflow-hidden rounded-md border border-line" aria-hidden>
                    {[s.reference.p5, s.reference.p50, s.reference.p95].map((v, i) => (
                      <div key={i} className="flex-1" style={{ background: swatch(v, s.reference.cast && castAt(s.reference.cast, ZONE_CENTRE[ZONES[i]])) }} />
                    ))}
                  </div>
                ) : <div className="h-8 w-24 rounded-md bg-ground" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{l.name}{isUsableLook(s) && (s.count ?? 1) > 1 ? ` · ${s.count} references` : ""}</div>
                  <div className="text-sm text-muted">
                    {isUsableLook(s)
                      ? `Darks ${pct(s.reference.p5)} · middle ${pct(s.reference.p50)} · brights ${pct(s.reference.p95)} · colour ${pct(s.reference.saturation)}` +
                        (s.reference.cast
                          ? ` · tint ${ZONES.map((z) => castText(castAt(s.reference.cast!, ZONE_CENTRE[z]))).join(" / ")}`
                          : " · no tint measured, drop the reference in again for Color Grading") +
                        (s.version === 4 ? "" : " · no colours measured, drop the reference in again for the Color Mixer")
                      : "Made with an earlier version. Drop the reference photo in again to reuse it."}
                    {" · "}{formatDate(l.created_at)}
                  </div>
                </div>
                {isUsableLook(s) && <Link href={`/generate?look=${l.id}`} className="rounded-lg bg-ink px-3 py-1.5 text-sm text-white">Use</Link>}
                <DeleteButton table="looks" id={l.id} confirmText={`Delete the look "${l.name}"? Its past presets stay in history.`} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
