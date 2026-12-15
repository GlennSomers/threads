"use client";
import { gradeRows, hueName, mixRows, panelRows } from "@/lib/preset/explain";
import { WHITE_BALANCE_NOTE } from "@/lib/preset/sliders";
import type { Grade, MixAdjust, Sliders } from "@/lib/preset/types";
import { mixOffKey } from "@/lib/xmp";

type Row = { key: string; label: string; display: string; text: string; swatch?: string; dim?: boolean };

/**
 * "What this preset does": each slider and colour wheel, its value and what it does in plain English.
 * With onToggle, each row has a switch: off means it is left out of the preset.
 * grade null: the look or shoot was measured before colour was, so there is no Color Grading.
 * mix null: measured before the Color Mixer was, so there is no mixer.
 */
export default function PresetPanel({ sliders, grade, mix, off, onToggle }: {
  sliders: Sliders; grade?: Grade | null; mix?: MixAdjust | null; off?: Set<string>; onToggle?: (key: string) => void;
}) {
  const tone: Row[] = panelRows(sliders);
  const colour: Row[] = grade
    ? gradeRows(grade).map((r) => ({ ...r, swatch: r.sat ? `hsl(${r.hue} ${Math.min(100, 30 + r.sat * 1.4)}% 55%)` : undefined }))
    : [];
  const mixer: Row[] = mix
    ? mixRows(mix).map((r) => ({ ...r, key: mixOffKey(r.key), swatch: `hsl(${r.hue} 75% 50%)`, dim: !r.measured }))
    : [];

  const list = (rows: Row[], label: string) => (
    <ul className="divide-y divide-line" aria-label={label}>
      {rows.map((row) => {
        const isOff = off?.has(row.key);
        return (
          <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 sm:flex-nowrap" data-slider={row.key} data-value={isOff ? "off" : row.display.replace(" stops", "")}>
            {onToggle && (
              <input
                type="checkbox"
                checked={!isOff}
                onChange={() => onToggle(row.key)}
                aria-label={`Include ${row.label} in the preset`}
                className="size-4 shrink-0 accent-ink"
              />
            )}
            <span className={`w-32 shrink-0 text-sm font-medium sm:w-36 ${isOff ? "text-muted line-through" : ""}`}>{row.label}</span>
            <span className={`flex shrink-0 items-center gap-2 sm:w-44 whitespace-nowrap font-mono text-sm tabular-nums ${isOff ? "text-muted line-through" : row.dim ? "text-muted" : ""}`}>
              {row.swatch && <span className="inline-block size-3 shrink-0 rounded-full border border-line" style={{ background: row.swatch }} aria-hidden />}
              {row.display}
            </span>
            <span className={`basis-full text-sm sm:basis-auto sm:pl-0 ${onToggle ? "pl-7" : ""} ${isOff ? "text-muted" : ""}`}>
              {isOff ? "Off: left out of the preset, so Lightroom won't touch it." : row.text.slice(row.text.indexOf(":") + 2)}
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      {list(tone, "What this preset does to the tones")}
      <h3 className="mt-5 text-sm font-semibold">Color Mixer</h3>
      {mix ? (
        <>
          <p className="mt-1 text-xs text-muted">
            Hue, Saturation, Luminance for each colour, as in Lightroom&apos;s Color Mixer. Luminance stays at 0: how bright a
            colour is mostly comes from what it belongs to in the photo, not from the edit.
          </p>
          {list(mixer, "What this preset does to each colour")}
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">
          No Color Mixer in this preset. It was made before the Generator measured each colour. Drop the photos in again to add it.
        </p>
      )}
      <h3 className="mt-5 text-sm font-semibold">Color Grading</h3>
      {grade ? (
        <>
          {list(colour, "What this preset does to the colour")}
          <p className="mt-2 text-xs text-muted">
            Hue is the colour on Lightroom&apos;s wheel ({[30, 190, 220].map((h) => `${h} is ${hueName(h)}`).join(", ")}). Saturation is how strong the tint is.
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">
          No colour in this preset. This look was saved before the Generator measured colour. Drop the reference photo in again to add Color Grading.
        </p>
      )}
      <p className="mt-3 text-sm text-muted">{WHITE_BALANCE_NOTE}</p>
    </div>
  );
}
