"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import BeforeAfter from "@/components/BeforeAfter";
import SliderList from "@/components/SliderList";
import { deriveSliders } from "@/lib/analysis/derive";
import { aggregate, measure } from "@/lib/analysis/measure";
import type { CameraInfo, ImageStats, LookStats, SliderResult } from "@/lib/analysis/types";
import { ACCEPT, MEASURE_SIZE, PREVIEW_SIZE, cameraLine, readCamera, readPixels, type Pixels } from "@/lib/browser/load";
import type { LookRow } from "@/lib/db";
import { createClient } from "@/lib/supabase/client";
import { buildXmp, presetFileName } from "@/lib/xmp";

type Photo = { id: string; name: string; url: string; file: File; stats: ImageStats; camera: CameraInfo };
const MAX_REF = 6;
const MAX_SELECTS = 12;

async function readPhotos(files: FileList | File[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const file of Array.from(files)) {
    const [px, camera] = await Promise.all([readPixels(file, MEASURE_SIZE), readCamera(file)]);
    out.push({
      id: crypto.randomUUID(),
      name: file.name,
      url: URL.createObjectURL(file),
      file,
      stats: measure(px.data, px.width, px.height),
      camera,
    });
  }
  return out;
}

function Section({ n, title, children, hint }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="flex items-baseline gap-2 text-lg font-semibold">
        <span className="text-muted">{n}</span> {title}
      </h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function PhotoPicker({ label, max, onFiles, busy }: { label: string; max: number; onFiles: (f: File[]) => void; busy: boolean }) {
  return (
    <label className="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-muted/50 px-4 py-6 text-sm text-muted hover:border-ink hover:text-ink">
      <input
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          if (e.target.files) onFiles(Array.from(e.target.files).slice(0, max));
          e.target.value = "";
        }}
      />
      {busy ? "Measuring…" : label}
    </label>
  );
}

function Thumbs({ photos, selected, onSelect, onRemove }: {
  photos: Photo[]; selected?: string; onSelect?: (id: string) => void; onRemove: (id: string) => void;
}) {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {photos.map((p) => (
        <li key={p.id} className={`overflow-hidden rounded-lg border ${selected === p.id ? "border-ink ring-2 ring-ink" : "border-line"}`}>
          <button type="button" onClick={() => onSelect?.(p.id)} className="block w-full" disabled={!onSelect}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.name} className="aspect-[4/3] w-full object-cover" />
          </button>
          <div className="flex items-start justify-between gap-2 p-2">
            <div className="min-w-0 text-xs">
              <div className="truncate font-medium">{p.name}</div>
              <div className="truncate text-muted">{cameraLine(p.camera) || "No camera data"}</div>
            </div>
            <button type="button" onClick={() => onRemove(p.id)} className="text-xs text-muted hover:text-ink" aria-label={`Remove ${p.name}`}>
              ✕
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function GenerateClient({ looks: initialLooks, initialLookId }: { looks: LookRow[]; initialLookId?: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [looks, setLooks] = useState(initialLooks);
  const [mode, setMode] = useState<"saved" | "new">(initialLooks.length ? "saved" : "new");
  const [lookId, setLookId] = useState(initialLookId ?? initialLooks[0]?.id ?? "");
  const [refPhotos, setRefPhotos] = useState<Photo[]>([]);
  const [lookName, setLookName] = useState("");
  const [selects, setSelects] = useState<Photo[]>([]);
  const [previewId, setPreviewId] = useState<string>();
  const [previewPx, setPreviewPx] = useState<Pixels>();
  const [busy, setBusy] = useState<"" | "ref" | "selects" | "generate" | "download">("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ generationId?: string; lookId?: string; sliders: SliderResult; shoot: LookStats }>();
  const [presetName, setPresetName] = useState("");
  const [saved, setSaved] = useState("");

  const refStats: LookStats | undefined =
    mode === "saved"
      ? looks.find((l) => l.id === lookId)?.reference_stats
      : refPhotos.length
        ? aggregate(refPhotos.map((p) => p.stats), refPhotos.map((p) => p.camera))
        : undefined;

  async function addRefs(files: File[]) {
    setBusy("ref"); setError("");
    try {
      const add = await readPhotos(files);
      setRefPhotos((r) => [...r, ...add].slice(0, MAX_REF));
      setResult(undefined);
    } catch {
      setError("Couldn't read one of those files. Use JPEG, PNG, WebP or AVIF exports.");
    }
    setBusy("");
  }

  async function addSelects(files: File[]) {
    setBusy("selects"); setError("");
    try {
      const add = await readPhotos(files);
      setSelects((s) => [...s, ...add].slice(0, MAX_SELECTS));
      if (!previewId && add[0]) await choosePreview(add[0]);
      setResult(undefined);
    } catch {
      setError("Couldn't read one of those files. Use JPEG, PNG, WebP or AVIF exports.");
    }
    setBusy("");
  }

  async function choosePreview(p: Photo) {
    setPreviewId(p.id);
    setPreviewPx(await readPixels(p.file, PREVIEW_SIZE));
  }

  async function generate() {
    if (!refStats || selects.length === 0) return;
    setBusy("generate"); setError(""); setSaved("");
    const shoot = aggregate(selects.map((p) => p.stats), selects.map((p) => p.camera));
    const sliders = deriveSliders(refStats, shoot);
    let useLookId = mode === "saved" ? lookId : undefined;
    let name = mode === "saved" ? looks.find((l) => l.id === lookId)?.name ?? "Look" : lookName.trim();

    if (mode === "new") {
      if (!name) name = `Look ${new Date().toLocaleDateString("en-IE")}`;
      const { data, error } = await supabase
        .from("looks")
        .insert({ name, reference_stats: refStats })
        .select("id, name, reference_stats, created_at")
        .single();
      if (error) setError(`Couldn't save the look: ${error.message}`);
      else {
        useLookId = data.id;
        setLooks((l) => [data as LookRow, ...l]);
        setLookId(data.id);
        setMode("saved");
        setRefPhotos([]);
        setLookName("");
      }
    }

    const preset = `${name} preset`;
    setPresetName(preset);
    const { data: gen, error: genError } = await supabase
      .from("generations")
      .insert({ look_id: useLookId ?? null, shoot_stats: shoot, sliders: { ...sliders, presetName: preset } })
      .select("id")
      .single();
    if (genError) setError(`Sliders worked out, but not saved to history: ${genError.message}`);
    setResult({ generationId: gen?.id, lookId: useLookId, sliders, shoot });
    setBusy("");
  }

  async function download() {
    if (!result) return;
    setBusy("download"); setSaved("");
    const name = presetName.trim() || "Preset";
    const { xml, lightroomVersion } = buildXmp(name, result.sliders.values);
    const blob = new Blob([xml], { type: "application/rdf+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = presetFileName(name);
    a.click();
    URL.revokeObjectURL(a.href);

    if (result.generationId) {
      const { data: auth } = await supabase.auth.getUser();
      const path = `${auth.user?.id}/${result.generationId}-${Date.now()}.xmp`;
      const up = await supabase.storage.from("presets").upload(path, blob, { contentType: "application/rdf+xml" });
      if (up.error) {
        setError(`Downloaded, but the file wasn't saved to history: ${up.error.message}`);
      } else {
        const { error } = await supabase
          .from("xmps")
          .insert({ generation_id: result.generationId, file_path: path, lightroom_version: lightroomVersion });
        if (error) setError(`Downloaded, but not recorded in history: ${error.message}`);
        else setSaved("Saved to history.");
      }
    }
    setBusy("");
  }

  const cameraNote = (() => {
    const refCams = new Set(refStats?.cameras.map((c) => c.model).filter(Boolean));
    const shootCams = new Set(selects.map((p) => p.camera.model).filter(Boolean));
    if (!refCams.size || !shootCams.size) return "";
    const overlap = [...shootCams].some((m) => refCams.has(m));
    return overlap ? "" : "The reference and the shoot come from different cameras. Expect to tweak more by hand.";
  })();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Make a preset</h1>
        <p className="mt-1 text-sm text-muted">Photos are read in your browser and never uploaded. Only the numbers measured from them are saved.</p>
      </div>

      <Section n={1} title="Reference look" hint="The edited photos whose look you want. One works. Three to six from the same edit works better.">
        <div className="mb-4 inline-flex rounded-lg bg-ground p-1 text-sm">
          {looks.length > 0 && (
            <button type="button" onClick={() => setMode("saved")} className={`rounded-md px-3 py-1 ${mode === "saved" ? "bg-white shadow-sm" : "text-muted"}`}>
              Saved look
            </button>
          )}
          <button type="button" onClick={() => setMode("new")} className={`rounded-md px-3 py-1 ${mode === "new" ? "bg-white shadow-sm" : "text-muted"}`}>
            New from photos
          </button>
        </div>

        {mode === "saved" ? (
          <select value={lookId} onChange={(e) => { setLookId(e.target.value); setResult(undefined); }} className="w-full rounded-lg border border-line bg-white px-3 py-2 sm:w-80">
            {looks.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.reference_stats.imageCount} photo{l.reference_stats.imageCount === 1 ? "" : "s"})
              </option>
            ))}
          </select>
        ) : (
          <>
            <input
              value={lookName}
              onChange={(e) => setLookName(e.target.value)}
              placeholder="Name this look, e.g. Soft summer film"
              className="mb-3 w-full rounded-lg border border-line px-3 py-2 sm:w-80"
            />
            {refPhotos.length < MAX_REF && (
              <PhotoPicker label={`Choose reference photos (up to ${MAX_REF})`} max={MAX_REF - refPhotos.length} onFiles={addRefs} busy={busy === "ref"} />
            )}
            <Thumbs photos={refPhotos} onRemove={(id) => setRefPhotos((r) => r.filter((p) => p.id !== id))} />
            <p className="mt-2 text-xs text-muted">The look is saved when you generate.</p>
          </>
        )}
      </Section>

      <Section n={2} title="Selects from the shoot" hint="Unedited photos from the shoot you want the preset for. Tap one to preview it.">
        {selects.length < MAX_SELECTS && (
          <PhotoPicker label={`Choose photos from the shoot (up to ${MAX_SELECTS})`} max={MAX_SELECTS - selects.length} onFiles={addSelects} busy={busy === "selects"} />
        )}
        <Thumbs
          photos={selects}
          selected={previewId}
          onSelect={(id) => { const p = selects.find((s) => s.id === id); if (p) choosePreview(p); }}
          onRemove={(id) => {
            setSelects((s) => s.filter((p) => p.id !== id));
            if (previewId === id) { setPreviewId(undefined); setPreviewPx(undefined); }
            setResult(undefined);
          }}
        />
        {cameraNote && <p className="mt-3 text-sm text-muted">{cameraNote}</p>}
      </Section>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={generate}
          disabled={!refStats || selects.length === 0 || busy !== ""}
          className="rounded-lg bg-ink px-5 py-2.5 font-medium text-white disabled:opacity-40"
        >
          {busy === "generate" ? "Working it out…" : "Work out the sliders"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {result && (
        <>
          <Section n={3} title="Sliders" hint="Worked out from how your shoot differs from the reference. White balance and tint are left alone.">
            <SliderList notes={result.sliders.notes} />
          </Section>

          <Section n={4} title="Before and after">
            {previewPx ? <BeforeAfter pixels={previewPx} values={result.sliders.values} /> : <p className="text-sm text-muted">Tap a select above to preview it.</p>}
          </Section>

          <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-5 shadow-sm">
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              aria-label="Preset name"
              className="w-full rounded-lg border border-line px-3 py-2 sm:w-80"
            />
            <button type="button" onClick={download} disabled={busy !== ""} className="rounded-lg bg-ink px-5 py-2.5 font-medium text-white disabled:opacity-40">
              {busy === "download" ? "Saving…" : "Download .xmp preset"}
            </button>
            {saved && <span className="text-sm text-muted">{saved} <Link href="/history" className="underline">History</Link></span>}
            <p className="w-full text-xs text-muted">
              In Lightroom Classic: Develop, Presets panel, +, Import Presets. In Lightroom: Edit, Presets, ⋯, Import Presets.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
