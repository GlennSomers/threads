"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buildXmp, presetFileName, templateFromLightroomVersion } from "@/lib/xmp";

/** Downloads the stored preset file. If storage misses it, rebuilds it from the saved sliders and template. */
export default function XmpDownload({ filePath, lightroomVersion, name, values }: {
  filePath?: string; lightroomVersion?: string; name: string; values: Record<string, number>;
}) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    let blob: Blob | null = null;
    if (filePath) {
      const { data } = await createClient().storage.from("presets").download(filePath);
      blob = data;
    }
    if (!blob) {
      const { xml } = buildXmp(name, values, lightroomVersion ? templateFromLightroomVersion(lightroomVersion) : undefined);
      blob = new Blob([xml], { type: "application/rdf+xml" });
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = presetFileName(name);
    a.click();
    URL.revokeObjectURL(a.href);
    setBusy(false);
  }
  return (
    <button type="button" onClick={go} disabled={busy} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink disabled:opacity-40">
      {busy ? "…" : "Download .xmp"}
    </button>
  );
}
