"use client";
import { useEffect, useRef, useState } from "react";
import { render } from "@/lib/analysis/render";
import type { Pixels } from "@/lib/browser/load";

/** Draws the photo twice, before and after, with a draggable split. */
export default function BeforeAfter({ pixels, values }: { pixels: Pixels; values: Record<string, number> }) {
  const before = useRef<HTMLCanvasElement>(null);
  const after = useRef<HTMLCanvasElement>(null);
  const [split, setSplit] = useState(50);

  useEffect(() => {
    const { data, width, height } = pixels;
    for (const c of [before.current, after.current]) {
      if (c) { c.width = width; c.height = height; }
    }
    before.current?.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    const out = render(data, width, height, values);
    after.current?.getContext("2d")?.putImageData(new ImageData(out, width, height), 0, 0);
  }, [pixels, values]);

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-black">
        <canvas ref={before} className="block h-auto w-full" />
        <canvas
          ref={after}
          className="absolute inset-0 block h-full w-full"
          style={{ clipPath: `inset(0 0 0 ${split}%)` }}
        />
        <div className="pointer-events-none absolute inset-y-0 w-px bg-white/90" style={{ left: `${split}%` }} />
        <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Before</span>
        <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">After</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Move the before and after split"
        className="mt-3 w-full accent-ink"
      />
      <p className="text-xs text-muted">
        Preview drawn in your browser with the same maths as the sliders. Lightroom will render it a little differently.
      </p>
    </div>
  );
}
