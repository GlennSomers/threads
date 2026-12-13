"use client";
import { panelRows } from "@/lib/preset/explain";
import { WHITE_BALANCE_NOTE } from "@/lib/preset/sliders";
import type { SliderKey, Sliders } from "@/lib/preset/types";

/**
 * "What this preset does": each slider, its value and what it does in plain English.
 * With onToggle, each row has a switch: off means the slider is left out of the preset.
 */
export default function PresetPanel({ sliders, off, onToggle }: {
  sliders: Sliders; off?: Set<SliderKey>; onToggle?: (key: SliderKey) => void;
}) {
  return (
    <div>
      <ul className="divide-y divide-line" aria-label="What this preset does">
        {panelRows(sliders).map((row) => {
          const isOff = off?.has(row.key);
          return (
            <li key={row.key} className="flex items-center gap-3 py-2.5" data-slider={row.key} data-value={isOff ? "off" : row.display.replace(" stops", "")}>
              {onToggle && (
                <input
                  type="checkbox"
                  checked={!isOff}
                  onChange={() => onToggle(row.key)}
                  aria-label={`Include ${row.label} in the preset`}
                  className="size-4 shrink-0 accent-ink"
                />
              )}
              <span className={`w-24 shrink-0 text-sm font-medium ${isOff ? "text-muted line-through" : ""}`}>{row.label}</span>
              <span className={`w-28 shrink-0 whitespace-nowrap font-mono text-sm tabular-nums ${isOff ? "text-muted line-through" : ""}`}>{row.display}</span>
              <span className={`text-sm ${isOff ? "text-muted" : ""}`}>
                {isOff ? "Off: left out of the preset, so Lightroom won't touch it." : row.text.slice(row.text.indexOf(":") + 2)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-muted">{WHITE_BALANCE_NOTE}</p>
    </div>
  );
}
