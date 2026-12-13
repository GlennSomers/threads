import { chromaToHueSat, clamp, hueDiff, quantile } from "./color.ts";
import {
  BAND_HUE_DEGREES,
  BAND_LUM_SCALE,
  GRADE_SCALE,
  VIGNETTE_PER_UNIT,
  satCurve,
  toneCurve,
  ZERO_TONE,
  type Tone,
} from "./model.ts";
import { BANDS, type LookStats, type SliderNote, type SliderResult, type ZoneStats } from "./types.ts";

const LUM_Q = [0.01, 0.03, 0.1, 0.25, 0.5, 0.75, 0.9, 0.97, 0.99];
const SAT_Q = [0.1, 0.25, 0.5, 0.75, 0.9];

/** Pattern search: nudge one parameter at a time, keep what lowers the loss, shrink the step. */
function fit(start: number[], steps: number[], lo: number[], hi: number[], loss: (p: number[]) => number) {
  const p = [...start];
  const step = [...steps];
  let best = loss(p);
  for (let iter = 0; iter < 600; iter++) {
    let improved = false;
    for (let i = 0; i < p.length; i++) {
      for (const dir of [1, -1]) {
        const trial = [...p];
        trial[i] = clamp(p[i] + dir * step[i], lo[i], hi[i]);
        const l = loss(trial);
        if (l < best - 1e-12) {
          best = l;
          p[i] = trial[i];
          improved = true;
          break;
        }
      }
    }
    if (!improved) {
      let done = true;
      for (let i = 0; i < step.length; i++) {
        step[i] /= 2;
        if (step[i] > steps[i] / 256) done = false;
      }
      if (done) break;
    }
  }
  return p;
}

export function fitTone(ref: LookStats, shoot: LookStats): Tone {
  const qs = LUM_Q.map((q) => quantile(shoot.lumHist, q));
  const qr = LUM_Q.map((q) => quantile(ref.lumHist, q));
  const toTone = (p: number[]): Tone => ({
    exposure: p[0], contrast: p[1], highlights: p[2], shadows: p[3], whites: p[4], blacks: p[5],
  });
  const loss = (p: number[]) => {
    const t = toTone(p);
    let e = 0;
    for (let i = 0; i < qs.length; i++) e += (toneCurve(qs[i], t) - qr[i]) ** 2;
    // A small pull toward zero keeps sliders quiet when they would barely help.
    let reg = 0.002 * p[0] * p[0];
    for (let i = 1; i < 6; i++) reg += 2e-7 * p[i] * p[i];
    return e + reg;
  };
  const p = fit([0, 0, 0, 0, 0, 0], [0.5, 40, 40, 40, 40, 40], [-2.5, -80, -100, -100, -100, -100], [2.5, 80, 100, 100, 100, 100], loss);
  return toTone(p);
}

export function fitSaturation(ref: LookStats, shoot: LookStats) {
  const qs = SAT_Q.map((q) => quantile(shoot.satHist, q));
  const qr = SAT_Q.map((q) => quantile(ref.satHist, q));
  const loss = (p: number[]) => {
    let e = 0;
    for (let i = 0; i < qs.length; i++) e += (satCurve(qs[i], p[0], p[1]) - qr[i]) ** 2;
    return e + 2e-7 * (p[0] * p[0] + p[1] * p[1]);
  };
  const [saturation, vibrance] = fit([0, 0], [30, 30], [-60, -60], [60, 60], loss);
  return { saturation, vibrance };
}

function vignetteRatio(s: LookStats, tone: Tone = ZERO_TONE) {
  const mean = (h: number[]) => h.reduce((a, p, i) => a + p * toneCurve((i + 0.5) / 64, tone), 0);
  const c = mean(s.centreHist);
  return c > 0.02 ? mean(s.edgeHist) / c : 1;
}

const MIN_BAND = 0.02; // a colour must cover 2% of the frame in both sets before we touch it

/** Shadow or highlight colour relative to the midtones, so a whole-image colour cast is ignored. */
function relCast(zone: ZoneStats, mids: ZoneStats): [number, number, number] {
  return [zone.r - mids.r, zone.g - mids.g, zone.b - mids.b];
}

export function deriveSliders(ref: LookStats, shoot: LookStats): SliderResult {
  const tone = fitTone(ref, shoot);
  const { saturation, vibrance } = fitSaturation(ref, shoot);
  const values: Record<string, number> = {
    Exposure2012: Math.round(tone.exposure * 100) / 100,
    Contrast2012: Math.round(tone.contrast),
    Highlights2012: Math.round(tone.highlights),
    Shadows2012: Math.round(tone.shadows),
    Whites2012: Math.round(tone.whites),
    Blacks2012: Math.round(tone.blacks),
    Saturation: Math.round(saturation),
    Vibrance: Math.round(vibrance),
  };

  // Clarity: compare local contrast after allowing for what the tone sliders already add.
  const q25 = quantile(shoot.lumHist, 0.25), q75 = quantile(shoot.lumHist, 0.75);
  const slope = q75 - q25 > 0.02 ? (toneCurve(q75, tone) - toneCurve(q25, tone)) / (q75 - q25) : 1;
  const predicted = shoot.localContrast * slope;
  values.Clarity2012 = predicted > 1e-4 ? Math.round(clamp((ref.localContrast / predicted - 1) * 100, -40, 40)) : 0;

  // HSL per colour band.
  const globalSat = (s: number) => satCurve(s, saturation, vibrance);
  BANDS.forEach((name, i) => {
    const r = ref.bands[i], s = shoot.bands[i];
    let hue = 0, sat = 0, lum = 0;
    if (r.weight >= MIN_BAND && s.weight >= MIN_BAND) {
      const after = globalSat(s.sat);
      if (after > 0.02) sat = clamp((r.sat / after - 1) * 100, -60, 60);
      lum = clamp(((r.lum - toneCurve(s.lum, tone)) / BAND_LUM_SCALE) * 100, -50, 50);
      // Halved on purpose: band hue also moves with subject matter, not only with editing.
      hue = clamp(((hueDiff(r.hue, s.hue) * 0.5) / BAND_HUE_DEGREES) * 100, -40, 40);
    }
    // Under 5 is noise at this level of measuring, so it stays at 0.
    const quiet = (x: number) => (Math.abs(x) < 5 ? 0 : Math.round(x));
    values[`HueAdjustment${name}`] = quiet(hue);
    values[`SaturationAdjustment${name}`] = quiet(sat);
    values[`LuminanceAdjustment${name}`] = quiet(lum);
  });

  // Colour grading of shadows and highlights, measured against the midtones.
  const grade = (key: "shadows" | "highlights") => {
    const a = relCast(ref.zones[key], ref.zones.mids);
    const b = relCast(shoot.zones[key], shoot.zones.mids);
    if (ref.zones[key].weight < 0.03 || shoot.zones[key].weight < 0.03) return { hue: 0, sat: 0 };
    const { hue, strength } = chromaToHueSat([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
    const sat = clamp(strength * GRADE_SCALE, 0, 50);
    return sat < 6 ? { hue: 0, sat: 0 } : { hue: Math.round(hue), sat: Math.round(sat) };
  };
  const sh = grade("shadows"), hi = grade("highlights");
  values.ColorGradeShadowHue = sh.hue;
  values.ColorGradeShadowSat = sh.sat;
  values.ColorGradeHighlightHue = hi.hue;
  values.ColorGradeHighlightSat = hi.sat;

  // Vignette: edge brightness over centre brightness, with the shoot's tone sliders applied
  // first, so a brighter or darker shoot does not read as a vignette.
  // What sits at the edges also changes this ratio, so only half the gap is applied.
  const vig = clamp(0.5 * (vignetteRatio(ref) - vignetteRatio(shoot, tone)) * VIGNETTE_PER_UNIT, -40, 40);
  values.PostCropVignetteAmount = Math.abs(vig) < 8 ? 0 : Math.round(vig);

  return { modelVersion: 1, values, notes: explain(values, ref, shoot, tone) };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (v: number, d = 0) => (v > 0 ? "+" : "") + v.toFixed(d);
const HUE_NAMES: [number, string][] = [
  [15, "red"], [45, "orange"], [70, "yellow"], [150, "green"], [200, "teal"],
  [255, "blue"], [290, "purple"], [335, "magenta"], [360, "red"],
];
const hueName = (h: number) => HUE_NAMES.find(([max]) => h < max)?.[1] ?? "red";

function explain(v: Record<string, number>, ref: LookStats, shoot: LookStats, tone: Tone): SliderNote[] {
  const notes: SliderNote[] = [];
  const add = (key: string, label: string, text: string) => notes.push({ key, label, value: v[key], text });
  const med = (s: LookStats) => quantile(s.lumHist, 0.5);

  if (v.Exposure2012 !== 0) {
    add("Exposure2012", "Exposure",
      `${v.Exposure2012 > 0 ? "Brightens" : "Darkens"} the whole photo by ${Math.abs(v.Exposure2012).toFixed(2)} stops. ` +
      `Your shoot's middle brightness is ${pct(med(shoot))}, the reference sits at ${pct(med(ref))}.`);
  }
  if (v.Contrast2012 !== 0) {
    add("Contrast2012", "Contrast", v.Contrast2012 > 0
      ? "Pushes darks and brights further apart, so the photo looks punchier."
      : "Pulls darks and brights closer together, for a softer, flatter look.");
  }
  if (v.Highlights2012 !== 0) {
    add("Highlights2012", "Highlights", v.Highlights2012 > 0
      ? "Lifts the bright areas (skies, skin in sun, white walls) without touching the darks."
      : "Pulls the bright areas down so skies and bright skin keep their detail.");
  }
  if (v.Shadows2012 !== 0) {
    add("Shadows2012", "Shadows", v.Shadows2012 > 0
      ? "Opens up the dark areas so you see more detail in them."
      : "Deepens the dark areas for a moodier frame.");
  }
  if (v.Whites2012 !== 0) {
    add("Whites2012", "Whites", v.Whites2012 > 0
      ? "Moves the brightest point up, so the brightest whites get cleaner."
      : "Moves the brightest point down, so nothing looks blown out.");
  }
  if (v.Blacks2012 !== 0) {
    add("Blacks2012", "Blacks", v.Blacks2012 > 0
      ? `Lifts the darkest point, giving the faded, matte black of the reference (its darkest 1% sits at ${pct(quantile(ref.lumHist, 0.01))}).`
      : "Moves the darkest point down, so blacks turn properly black.");
  }
  if (v.Clarity2012 !== 0) {
    add("Clarity2012", "Clarity", v.Clarity2012 > 0
      ? "Adds punch to edges and texture in the midtones."
      : "Softens edges and texture in the midtones, a gentler, glowier feel.");
  }
  if (v.Vibrance !== 0) {
    add("Vibrance", "Vibrance", v.Vibrance > 0
      ? "Boosts the muted colours more than the strong ones."
      : "Calms the muted colours more than the strong ones.");
  }
  if (v.Saturation !== 0) {
    add("Saturation", "Saturation", v.Saturation > 0
      ? "Makes every colour stronger by the same amount."
      : "Makes every colour weaker by the same amount.");
  }

  BANDS.forEach((name, i) => {
    const next = BANDS[(i + 1) % 8].toLowerCase(), prev = BANDS[(i + 7) % 8].toLowerCase();
    const h = v[`HueAdjustment${name}`], s = v[`SaturationAdjustment${name}`], l = v[`LuminanceAdjustment${name}`];
    const parts: string[] = [];
    if (h !== 0) parts.push(`turns ${name.toLowerCase()}s toward ${h > 0 ? next : prev} (hue ${signed(h)})`);
    if (s !== 0) parts.push(`makes ${parts.length ? "them" : name.toLowerCase() + "s"} ${s > 0 ? "stronger" : "more muted"} (saturation ${signed(s)})`);
    if (l !== 0) parts.push(`makes ${parts.length ? "them" : name.toLowerCase() + "s"} ${l > 0 ? "brighter" : "darker"} (luminance ${signed(l)})`);
    if (parts.length) {
      const text = parts.join(", ").replace(/, ([^,]*)$/, " and $1");
      notes.push({ key: `HSL${name}`, label: `${name} (HSL)`, value: s || l || h, text: text[0].toUpperCase() + text.slice(1) + "." });
    }
  });

  if (v.ColorGradeShadowSat > 0) {
    add("ColorGradeShadowSat", "Shadow colour",
      `Tints the shadows ${hueName(v.ColorGradeShadowHue)} (hue ${v.ColorGradeShadowHue}, strength ${v.ColorGradeShadowSat}). Measured against the midtones, so white balance is left alone.`);
  }
  if (v.ColorGradeHighlightSat > 0) {
    add("ColorGradeHighlightSat", "Highlight colour",
      `Tints the highlights ${hueName(v.ColorGradeHighlightHue)} (hue ${v.ColorGradeHighlightHue}, strength ${v.ColorGradeHighlightSat}). Measured against the midtones, so white balance is left alone.`);
  }
  if (v.PostCropVignetteAmount !== 0) {
    add("PostCropVignetteAmount", "Vignette", v.PostCropVignetteAmount < 0
      ? "Darkens the corners to pull the eye to the middle, like the reference. What's in the corners also affects this one, so check it by eye."
      : "Brightens the corners, so the edges match the reference's even light. What's in the corners also affects this one, so check it by eye.");
  }
  void tone;
  return notes;
}
