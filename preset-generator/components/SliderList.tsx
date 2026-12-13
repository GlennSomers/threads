import type { SliderNote } from "@/lib/analysis/types";

const show = (n: SliderNote) =>
  n.key === "Exposure2012" ? (n.value > 0 ? "+" : "") + n.value.toFixed(2) : (n.value > 0 ? "+" : "") + n.value;

export default function SliderList({ notes }: { notes: SliderNote[] }) {
  if (notes.length === 0) {
    return <p className="text-sm text-muted">Your shoot already matches the reference closely. Nothing to change.</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {notes.map((n) => (
        <li key={n.key} className="flex gap-4 py-3">
          <div className="w-32 shrink-0">
            <div className="text-sm font-medium">{n.label}</div>
            {!n.key.startsWith("HSL") && <div className="font-mono text-sm tabular-nums text-muted">{show(n)}</div>}
          </div>
          <p className="text-sm leading-6">{n.text}</p>
        </li>
      ))}
    </ul>
  );
}
