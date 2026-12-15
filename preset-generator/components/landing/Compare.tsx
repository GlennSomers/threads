"use client";
import Image, { type StaticImageData } from "next/image";
import { useState } from "react";

/** Before and after with a split you drag (or move with the keyboard). */
export default function Compare({ before, after, alt }: { before: StaticImageData; after: StaticImageData; alt: string }) {
  const [split, setSplit] = useState(50);
  return (
    <div className="relative overflow-hidden rounded-2xl bg-night-2 select-none">
      <Image src={before} alt={`${alt}, before`} placeholder="blur" sizes="(min-width: 1024px) 60vw, 100vw" className="block h-auto w-full" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
        <Image src={after} alt={`${alt}, after the preset`} sizes="(min-width: 1024px) 60vw, 100vw" className="block h-full w-full object-cover" />
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-amber" style={{ left: `${split}%` }}>
        <div className="absolute top-1/2 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-amber text-night text-sm font-bold">↔</div>
      </div>
      <span className="absolute left-3 top-3 rounded-md bg-black/60 px-2 py-1 text-xs text-white">Before</span>
      <span className="absolute right-3 top-3 rounded-md bg-black/60 px-2 py-1 text-xs text-white">After</span>
      <input
        type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Drag to compare before and after"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
