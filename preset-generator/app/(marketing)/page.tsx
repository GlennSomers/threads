import Image from "next/image";
import Link from "next/link";
import Compare from "@/components/landing/Compare";
import WaitlistForm from "@/components/landing/WaitlistForm";
import { panelRows } from "@/lib/preset/explain";
import type { Sliders } from "@/lib/preset/types";
import sample from "@/lib/landing/sample.json";
import hero from "@/public/landing/hero.webp";
import before from "@/public/landing/before.webp";
import after from "@/public/landing/after.webp";
import reference from "@/public/landing/reference.webp";
import forest from "@/public/landing/select-forest.webp";
import hills from "@/public/landing/select-hills.webp";
import road from "@/public/landing/select-road.webp";

// The slider list matches the before and after: both come from scripts/make-landing-images.ts.
const rows = panelRows(sample.sliders as Sliders);

const FAQ = [
  {
    q: "Where do my photos go?",
    a: "Nowhere. They're read in your browser and never uploaded. Each photo is measured on your device: how dark the darks are, where the middle sits, how bright the brights get, the contrast, the colour strength, the tint at each brightness and the average of each colour. Only those numbers are saved, so you can come back to a look later. The photos themselves never leave your computer.",
  },
  {
    q: "What is approximate?",
    a: "The preset gets your shoot closer to the reference. It won't reproduce it exactly. The sliders come from measuring how your photos differ from the reference, using a simple model of what each slider does. The preview on the page uses that same model, and Lightroom's own engine will render a little differently. White balance and tint are left alone because they belong to each photo. The colour of the look comes from the Color Mixer and Color Grading instead, which sit on top of each photo's own white balance. Give it two to five references in the same style and it separates the look from what's in the photos. That's why every slider is listed in plain English: you can see what moved and nudge it.",
  },
  {
    q: "Which Lightroom versions work?",
    a: "Presets are written for Lightroom Classic 13 or later, as a standard .xmp preset using Lightroom's own slider names. Import it from the Presets panel in the Develop module. Older versions of Lightroom Classic aren't supported.",
  },
  {
    q: "Is it a filter?",
    a: "No. A filter bakes a look into the pixels. This gives you a Lightroom preset: eight Basic-panel sliders (Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Vibrance, Saturation) that you can read, change or undo one by one.",
  },
];

function Step({ n, title, text, children }: { n: number; title: string; text: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-night-line bg-night-2">
      <div className="aspect-[4/3] overflow-hidden border-b border-night-line">{children}</div>
      <div className="p-5">
        <div className="text-sm font-semibold text-amber">Step {n}</div>
        <h3 className="mt-1 text-lg font-semibold text-white">{title}</h3>
        <p className="mt-1.5 text-sm leading-6 text-white/65">{text}</p>
      </div>
    </li>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-night text-white/90">
      {/* Hero */}
      <header className="relative isolate flex min-h-[92svh] flex-col overflow-hidden">
        <Image src={hero} alt="Mist rolling over green hills at sunrise" fill priority placeholder="blur" sizes="100vw" className="-z-10 object-cover" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-night via-night/70 to-night/20" />
        <nav className="mx-auto flex w-full max-w-6xl items-center px-5 py-5">
          <span className="text-sm font-semibold tracking-tight text-white">Preset Generator</span>
        </nav>
        <div className="mx-auto mt-auto w-full max-w-6xl px-5 pb-14 sm:pb-20">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-xs text-white/80 backdrop-blur">
            <span className="size-1.5 rounded-full bg-amber" /> For Lightroom Classic
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight text-white sm:text-6xl">
            A preset from your shoot and a look you love.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-7 text-white/75">
            Pick a reference and a few of your photos. Get a Lightroom preset with sliders you can read and undo, not a baked filter.
          </p>
          <div className="mt-8"><WaitlistForm /></div>
        </div>
      </header>

      <main>
        {/* Before and after */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:py-28" aria-labelledby="see">
          <h2 id="see" className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">See what the sliders do.</h2>
          <p className="mt-3 max-w-2xl text-white/65">
            A flat street frame, matched to a warm city reference. Drag across the photo. These sliders made the change, and each one says what it does.
          </p>
          <div className="mt-10 grid gap-6 lg:grid-cols-[3fr_2fr]">
            <div>
              <Compare before={before} after={after} alt="A city street" />
              <div className="mt-4 flex items-center gap-3 text-sm text-white/60">
                <Image src={reference} alt="The reference: a warm city skyline at golden hour" className="h-12 w-auto rounded-md" sizes="80px" />
                <span>Reference look. The preview is an approximation, Lightroom&apos;s own engine will differ.</span>
              </div>
            </div>
            <div className="rounded-2xl border border-night-line bg-night-2 p-5">
              <h3 className="font-semibold text-white">What this preset does</h3>
              <ul className="mt-3 divide-y divide-night-line">
                {rows.map((r) => (
                  <li key={r.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm sm:flex-nowrap">
                    <span className="w-24 shrink-0 text-white">{r.label}</span>
                    <span className="shrink-0 font-mono tabular-nums text-amber sm:w-24">{r.display}</span>
                    <span className="w-full text-white/65 sm:w-auto">{r.text.slice(r.text.indexOf(":") + 2)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-5 text-white/50">White balance and tint are left alone. They belong to each photo.</p>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-t border-night-line" aria-labelledby="how">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:py-28">
            <h2 id="how" className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">How it works</h2>
            <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <Step n={1} title="Pick a reference" text="One edited photo whose look you want. Yours, or one you admire.">
                <Image src={reference} alt="" className="h-full w-full object-cover" sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" />
              </Step>
              <Step n={2} title="Add your selects" text="Three to eight unedited photos from your shoot. They're measured in your browser.">
                <div className="grid h-full grid-cols-3 gap-1 bg-night p-1">
                  {[forest, hills, road].map((src, i) => (
                    <Image key={i} src={src} alt="" className="h-full w-full rounded object-cover" sizes="15vw" />
                  ))}
                </div>
              </Step>
              <Step n={3} title="Review the sliders" text="Every slider in plain English, with a before and after. Untick any you don't want.">
                <div className="flex h-full flex-col justify-center gap-2.5 bg-night px-5">
                  {rows.slice(0, 6).map((r) => {
                    const span = r.key === "Exposure2012" ? 2 : 100;
                    const w = Math.min(50, (Math.abs(r.value) / span) * 50);
                    return (
                      <div key={r.key} className="flex items-center gap-2 text-[11px] text-white/60">
                        <span className="w-16">{r.label}</span>
                        <div className="relative h-1 flex-1 rounded-full bg-white/10">
                          <div className="absolute inset-y-0 rounded-full bg-amber" style={r.value >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Step>
              <Step n={4} title="Import into Lightroom" text="Download the .xmp. In Develop, open Presets, press + and choose Import Presets.">
                <div className="flex h-full flex-col justify-center gap-2 bg-night px-5 font-mono text-xs">
                  <div className="text-white/40">Develop › Presets › +</div>
                  <div className="rounded-lg border border-night-line bg-night-2 px-3 py-2 text-white">Import Presets…</div>
                  <div className="rounded-lg border border-amber/50 bg-amber/10 px-3 py-2 text-amber">City-golden-preset.xmp</div>
                </div>
              </Step>
            </ol>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-night-line" aria-labelledby="faq">
          <div className="mx-auto max-w-3xl px-5 py-20 sm:py-28">
            <h2 id="faq" className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Questions</h2>
            <div className="mt-8 divide-y divide-night-line border-y border-night-line">
              {FAQ.map((f, i) => (
                <details key={f.q} className="group py-5" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-medium text-white">
                    {f.q}
                    <span className="text-amber transition group-open:rotate-45" aria-hidden>+</span>
                  </summary>
                  <p className="mt-3 leading-7 text-white/65">{f.a}</p>
                </details>
              ))}
            </div>
            <p className="mt-10 text-white/65">
              Want in early? <a href="#waitlist" className="text-amber underline underline-offset-4">Join the waitlist</a> at the top of the page.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-night-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-8 text-sm text-white/45 sm:flex-row sm:justify-between">
          <span>Preset Generator. Photos stay in your browser.</span>
          <span>
            Photos from Unsplash. Already have access? <Link href="/login" className="text-white/70 underline underline-offset-4">Sign in</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
