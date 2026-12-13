"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import BeforeAfter from "@/components/BeforeAfter";
import PresetPanel from "@/components/PresetPanel";
import { averageProfiles, measure } from "@/lib/preset/measure";
import { castText } from "@/lib/preset/explain";
import { castAt, mapGrade, mapSliders, predict, predictCast, ZONE_CENTRE, zeroGrade } from "@/lib/preset/sliders";
import { SLIDER_KEYS, ZONES, type Grade, type LookProfile, type Profile, type Sliders } from "@/lib/preset/types";
import {
  ACCEPT, MEASURE_SIZE, NO_CAMERA_WARNING, PREVIEW_SIZE, cameraLine, readCamera, readPixels,
  type Camera, type Pixels,
} from "@/lib/browser/load";
import { isUsableLook, type LookRow, type StoredSliders } from "@/lib/db";
import { createClient } from "@/lib/supabase/client";
import { buildXmp, presetFileName, presetValues } from "@/lib/xmp";

const MIN_SELECTS = 3;
const MAX_SELECTS = 8;

// A photo on the page: the File stays in memory for thumbnails and the preview, and only
// `profile` (a few numbers: tones, colour strength, tint) is ever saved.
type Photo = { id: string; name: string; url: string; file: File; profile: Profile; camera: Camera };

async function readPhoto(file: File): Promise<Photo> {
  const [px, camera] = await Promise.all([readPixels(file, MEASURE_SIZE), readCamera(file)]);
  return { id: crypto.randomUUID(), name: file.name, url: URL.createObjectURL(file), file, profile: measure(px.data, px.width, px.height), camera };
}

function DropZone({ title, detail, multiple, disabled, busy, onFiles, children }: {
  title: string; detail: string; multiple: boolean; disabled?: boolean; busy: boolean;
  onFiles: (files: File[]) => void; children?: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) onFiles(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/")));
      }}
      className={`rounded-2xl border-2 border-dashed bg-white p-4 transition ${over ? "border-ink" : "border-line"}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-sm text-muted">{detail}</span>
      </div>
      {!disabled && (
        <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl bg-ground px-4 py-8 text-center text-sm text-muted hover:text-ink">
          <input
            type="file" accept={ACCEPT} multiple={multiple} className="sr-only" disabled={busy}
            onChange={(e) => { if (e.target.files) onFiles(Array.from(e.target.files)); e.target.value = ""; }}
          />
          {busy ? "Measuring…" : <>Drop {multiple ? "photos" : "a photo"} here or <span className="underline">choose</span></>}
          <span className="mt-1 text-xs">JPEG, PNG, WebP or AVIF exports</span>
        </label>
      )}
      {children}
    </div>
  );
}

function PhotoCard({ p, selected, onSelect, onRemove }: { p: Photo; selected?: boolean; onSelect?: () => void; onRemove: () => void }) {
  const line = cameraLine(p.camera);
  return (
    <li className={`overflow-hidden rounded-lg border bg-white ${selected ? "border-ink ring-2 ring-ink" : "border-line"}`}>
      <button type="button" onClick={onSelect} disabled={!onSelect} className="block w-full" aria-label={onSelect ? `Preview ${p.name}` : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.url} alt={p.name} className="aspect-[3/2] w-full object-cover" />
      </button>
      <div className="flex items-start justify-between gap-2 p-2 text-xs">
        <div className="min-w-0">
          <div className="truncate font-medium">{p.name}</div>
          {p.camera.make ? (
            <div className="truncate text-muted">{line}</div>
          ) : (
            <div className="text-amber-700" role="status">{NO_CAMERA_WARNING}</div>
          )}
        </div>
        <button type="button" onClick={onRemove} className="text-muted hover:text-ink" aria-label={`Remove ${p.name}`}>✕</button>
      </div>
    </li>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export default function GenerateClient({ looks: initialLooks, initialLookId }: { looks: LookRow[]; initialLookId?: string }) {
  const supabase = useMemo(() => createClient(), []);
  const savedLooks = initialLooks.filter((l) => isUsableLook(l.reference_stats));
  const [lookId, setLookId] = useState(initialLookId && savedLooks.some((l) => l.id === initialLookId) ? initialLookId : "");
  const [reference, setReference] = useState<Photo>();
  const [selects, setSelects] = useState<Photo[]>([]);
  const [previewId, setPreviewId] = useState<string>();
  const [previewPx, setPreviewPx] = useState<Pixels>();
  const [busy, setBusy] = useState<"" | "ref" | "selects" | "save">("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ ref: Profile; shoot: ReturnType<typeof averageProfiles>; computed: Sliders; grade: Grade | null }>();
  const [off, setOff] = useState<Set<string>>(new Set());
  const [presetName, setPresetName] = useState("");
  const [saved, setSaved] = useState("");
  // The look saved for the current reference photo, so a second download doesn't save it again.
  const [refLook, setRefLook] = useState<{ photoId: string; lookId: string }>();

  const savedLook = savedLooks.find((l) => l.id === lookId);
  const refProfile: Profile | undefined = reference?.profile ?? (savedLook ? (savedLook.reference_stats as LookProfile).reference : undefined);
  const ready = !!refProfile && selects.length >= MIN_SELECTS && selects.length <= MAX_SELECTS;
  const empty = !reference && !savedLook && selects.length === 0;

  // The sliders that go in the file: switched-off ones count as 0 for the preview and are left out of the file.
  const active: Sliders | undefined = result
    ? (Object.fromEntries(SLIDER_KEYS.map((k) => [k, off.has(k) ? 0 : result.computed[k]])) as Sliders)
    : undefined;
  const activeGrade: Grade | null = result?.grade
    ? (Object.fromEntries(ZONES.map((z) => [z, off.has(z) ? { hue: 0, sat: 0 } : result.grade![z]])) as Grade)
    : null;

  function reset() { setResult(undefined); setOff(new Set()); setSaved(""); }

  async function addReference(files: File[]) {
    if (!files[0]) return;
    setBusy("ref"); setError("");
    try {
      setReference(await readPhoto(files[0]));
      setLookId("");
      reset();
    } catch {
      setError(`Couldn't read ${files[0].name}. Use a JPEG, PNG, WebP or AVIF export.`);
    }
    setBusy("");
  }

  async function addSelects(files: File[]) {
    const room = MAX_SELECTS - selects.length;
    if (files.length > room) setError(`Up to ${MAX_SELECTS} selects. Added the first ${room}.`);
    else setError("");
    setBusy("selects");
    const added: Photo[] = [];
    for (const f of files.slice(0, room)) {
      try { added.push(await readPhoto(f)); } catch { setError(`Couldn't read ${f.name}. Use a JPEG, PNG, WebP or AVIF export.`); }
    }
    setSelects((s) => [...s, ...added]);
    if (!previewId && added[0]) await choosePreview(added[0]);
    reset();
    setBusy("");
  }

  async function choosePreview(p: Photo) {
    setPreviewId(p.id);
    setPreviewPx(await readPixels(p.file, PREVIEW_SIZE));
  }

  function workOut() {
    if (!ready || !refProfile) return;
    const shoot = averageProfiles(selects.map((p) => p.profile));
    const computed = mapSliders(refProfile, shoot.average);
    setResult({ ref: refProfile, shoot, computed, grade: mapGrade(refProfile, shoot.average, computed) });
    setOff(new Set());
    setSaved("");
    if (!presetName) setPresetName(savedLook ? `${savedLook.name} preset` : `${(reference?.name ?? "Look").replace(/\.[^.]+$/, "")} preset`);
  }

  async function download() {
    if (!result || !active) return;
    setBusy("save"); setError(""); setSaved("");
    const name = presetName.trim() || "Preset";
    const values = presetValues(result.computed, result.grade, off);
    const { xml, lightroomVersion } = buildXmp(name, values);
    const blob = new Blob([xml], { type: "application/rdf+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = presetFileName(name);
    a.click();
    URL.revokeObjectURL(a.href);

    // Save the numbers, the sliders and the file. Never a photo.
    let useLookId = savedLook?.id ?? (refLook && refLook.photoId === reference?.id ? refLook.lookId : null);
    if (!useLookId && reference) {
      const look: LookProfile = { version: reference.profile.cast ? 3 : 2, reference: reference.profile };
      const { data, error } = await supabase.from("looks").insert({ name: reference.name.replace(/\.[^.]+$/, ""), reference_stats: look }).select("id").single();
      if (error) { setError(`Downloaded, but the look wasn't saved: ${error.message}`); setBusy(""); return; }
      useLookId = data.id;
      setRefLook({ photoId: reference.id, lookId: data.id });
    }
    const sliders: StoredSliders = { modelVersion: 3, computed: result.computed, grade: result.grade, values, off: [...off], presetName: name };
    const { data: gen, error: genError } = await supabase
      .from("generations").insert({ look_id: useLookId, shoot_stats: result.shoot, sliders }).select("id").single();
    if (genError) { setError(`Downloaded, but not saved to history: ${genError.message}`); setBusy(""); return; }
    const { data: auth } = await supabase.auth.getUser();
    const path = `${auth.user?.id}/${gen.id}.xmp`;
    // Sent as text, so the request body is the XML itself and nothing else.
    const up = await supabase.storage.from("presets").upload(path, xml, { contentType: "application/rdf+xml", upsert: true });
    if (up.error) { setError(`Downloaded, but the file wasn't stored: ${up.error.message}`); setBusy(""); return; }
    const { error: xErr } = await supabase.from("xmps").insert({ generation_id: gen.id, file_path: path, lightroom_version: lightroomVersion });
    if (xErr) setError(`Downloaded, but not recorded in history: ${xErr.message}`);
    else setSaved("Saved to history.");
    setBusy("");
  }

  const after = result && active ? predict(result.shoot.average, active) : undefined;
  const afterCast = result && active ? predictCast(result.shoot.average, active, activeGrade ?? zeroGrade()) : undefined;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Make a preset from a reference</h1>
        <p className="mt-2 rounded-xl bg-white px-4 py-3 text-sm">
          <strong>Your photos never leave this browser.</strong> Each one is measured on your device and only a few numbers are
          kept: dark, middle and bright tones, contrast, colour strength and the tint of the darks, middles and brights. No
          image is uploaded or stored.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <DropZone title="Reference" detail="1 photo" multiple={false} disabled={!!reference} busy={busy === "ref"} onFiles={addReference}>
          {reference && (
            <ul className="mt-3 max-w-56"><PhotoCard p={reference} onRemove={() => { setReference(undefined); reset(); }} /></ul>
          )}
          {!reference && savedLooks.length > 0 && (
            <label className="mt-3 block text-sm">
              <span className="text-muted">Or use a saved look </span>
              <select value={lookId} onChange={(e) => { setLookId(e.target.value); reset(); }} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2">
                <option value="">None</option>
                {savedLooks.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          )}
        </DropZone>

        <DropZone
          title="Selects" detail={`${selects.length ? `${selects.length} of ` : ""}${MIN_SELECTS} to ${MAX_SELECTS} photos`}
          multiple disabled={selects.length >= MAX_SELECTS} busy={busy === "selects"} onFiles={addSelects}
        >
          {selects.length > 0 && (
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {selects.map((p) => (
                <PhotoCard
                  key={p.id} p={p} selected={previewId === p.id} onSelect={() => choosePreview(p)}
                  onRemove={() => {
                    setSelects((s) => s.filter((x) => x.id !== p.id));
                    if (previewId === p.id) { setPreviewId(undefined); setPreviewPx(undefined); }
                    reset();
                  }}
                />
              ))}
            </ul>
          )}
          {selects.length > 0 && selects.length < MIN_SELECTS && (
            <p className="mt-2 text-sm text-muted">Add {MIN_SELECTS - selects.length} more. Three or more give a fair average of the shoot.</p>
          )}
        </DropZone>
      </div>

      {empty && (
        <section className="rounded-2xl bg-white p-5 text-sm">
          <h2 className="font-semibold">What makes a good reference</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>A finished edit whose look you want, exported as a JPEG at full size, not a screenshot.</li>
            <li>Similar light to your shoot. A sunny reference won&apos;t map well onto an overcast shoot.</li>
            <li>A similar scene: portrait for portraits, landscape for landscapes.</li>
            <li>Colour, not black and white, and no heavy crop or borders.</li>
          </ul>
          <h2 className="mt-4 font-semibold">And for the selects</h2>
          <p className="mt-1">Three to eight unedited photos from one shoot, typical of the set. Straight-out-of-camera JPEGs or neutral exports.</p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={workOut} disabled={!ready || busy !== ""} className="rounded-lg bg-ink px-5 py-2.5 font-medium text-white disabled:opacity-40">
          Work out the sliders
        </button>
        {!ready && !empty && <span className="text-sm text-muted">Needs a reference and {MIN_SELECTS} to {MAX_SELECTS} selects.</span>}
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      </div>

      {result && active && after && (
        <>
          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
            <section className="rounded-2xl bg-white p-5">
              <h2 className="text-lg font-semibold">Before and after</h2>
              <p className="mb-3 text-sm text-muted">Tap a select to preview it.</p>
              {previewPx ? <BeforeAfter pixels={previewPx} sliders={active} grade={activeGrade} /> : <p className="text-sm text-muted">Tap a select above to preview it.</p>}
            </section>

            <section className="rounded-2xl bg-white p-5">
              <h2 className="text-lg font-semibold">Measured, not guessed</h2>
              <table className="mt-3 w-full text-sm tabular-nums [&_td]:pr-3 [&_th]:pr-3">
                <thead className="text-left text-muted">
                  <tr><th className="font-normal" /><th className="font-normal">Reference</th><th className="font-normal">Shoot</th><th className="font-normal">With preset*</th></tr>
                </thead>
                <tbody>
                  {([["Darks (5th %)", "p5"], ["Middle (50th %)", "p50"], ["Brights (95th %)", "p95"], ["Colour strength", "saturation"]] as const).map(([label, k]) => (
                    <tr key={k} className="border-t border-line">
                      <td className="py-1.5">{label}</td>
                      <td>{pct(result.ref[k])}</td>
                      <td>{pct(result.shoot.average[k])}</td>
                      <td>{pct(after[k])}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-line">
                    <td className="py-1.5">Contrast (spread)</td>
                    <td>{pct(result.ref.contrast)}</td>
                    <td>{pct(result.shoot.average.contrast)}</td>
                    <td>{pct(after.contrast)}</td>
                  </tr>
                  {result.ref.cast && result.shoot.average.cast && afterCast && ZONES.map((z, i) => (
                    <tr key={z} className="border-t border-line">
                      <td className="py-1.5">{["Tint of darks", "Tint of middles", "Tint of brights"][i]}</td>
                      <td>{castText(castAt(result.ref.cast!, ZONE_CENTRE[z]))}</td>
                      <td>{castText(castAt(result.shoot.average.cast!, ZONE_CENTRE[z]))}</td>
                      <td>{castText(afterCast[z])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">
                Shoot is the average of {result.shoot.count} selects. *Where the simple model puts it. The preset gets your shoot
                closer to the reference. It won&apos;t reproduce it exactly. Tint reads the colour a photo leans toward at that
                brightness, scene included. n/a: too few pixels at that brightness.
              </p>
            </section>
          </div>

          <section className="rounded-2xl bg-white p-5">
            <h2 className="text-lg font-semibold">What this preset does</h2>
            <p className="mb-2 text-sm text-muted">Untick a slider or colour to leave it out. Nudge any of them in Lightroom after you apply it.</p>
            <PresetPanel
              sliders={result.computed}
              grade={result.grade}
              off={off}
              onToggle={(k) => { setOff((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; }); setSaved(""); }}
            />
          </section>

          <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-5">
            <input value={presetName} onChange={(e) => setPresetName(e.target.value)} aria-label="Preset name" className="w-full rounded-lg border border-line px-3 py-2 sm:w-80" />
            <button type="button" onClick={download} disabled={busy !== ""} className="rounded-lg bg-ink px-5 py-2.5 font-medium text-white disabled:opacity-40">
              {busy === "save" ? "Saving…" : "Download .xmp preset"}
            </button>
            {saved && <span className="text-sm text-muted">{saved} <Link href="/history" className="underline">History</Link></span>}
            <p className="w-full text-xs text-muted">
              For Lightroom Classic 13 or later: Develop module, Presets panel, +, Import Presets, then pick the .xmp file.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
