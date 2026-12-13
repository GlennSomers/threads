import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, measure } from "./measure.ts";
import { deriveSliders } from "./derive.ts";
import { render } from "./render.ts";
import { buildXmp } from "../xmp/index.ts";

// A synthetic scene: a horizontal gradient with a coloured block, as RGBA bytes.
function scene(w: number, h: number, gain = 1, satBoost = 1) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const base = (x / (w - 1)) * 230 + 10;
      let r = base, g = base, b = base;
      if (y < h / 3) { r = base; g = base * (1 - 0.5 * satBoost); b = base * (1 - 0.7 * satBoost); }
      if (y > (2 * h) / 3) { r = base * (1 - 0.6 * satBoost); g = base * (1 - 0.2 * satBoost); b = base; }
      d[i] = r * gain; d[i + 1] = g * gain; d[i + 2] = b * gain; d[i + 3] = 255;
    }
  }
  return d;
}

test("identical sets give near-zero sliders", () => {
  const s = aggregate([measure(scene(120, 90), 120, 90)]);
  const { values } = deriveSliders(s, s);
  assert.ok(Math.abs(values.Exposure2012) < 0.05, `exposure ${values.Exposure2012}`);
  for (const k of ["Contrast2012", "Highlights2012", "Shadows2012", "Saturation", "Vibrance", "Clarity2012"]) {
    assert.ok(Math.abs(values[k]) <= 3, `${k} ${values[k]}`);
  }
  assert.equal(values.PostCropVignetteAmount, 0);
});

test("a darker shoot gets a brighter preset", () => {
  const ref = aggregate([measure(scene(120, 90), 120, 90)]);
  const shoot = aggregate([measure(scene(120, 90, 0.6), 120, 90)]);
  const { values, notes } = deriveSliders(ref, shoot);
  assert.ok(values.Exposure2012 > 0.3, `exposure ${values.Exposure2012}`);
  assert.ok(notes.some((n) => n.key === "Exposure2012" && n.text.startsWith("Brightens")));
});

test("a duller shoot gets more saturation or vibrance", () => {
  const ref = aggregate([measure(scene(120, 90, 1, 1), 120, 90)]);
  const shoot = aggregate([measure(scene(120, 90, 1, 0.5), 120, 90)]);
  const { values } = deriveSliders(ref, shoot);
  assert.ok(values.Saturation + values.Vibrance > 20, `sat ${values.Saturation} vib ${values.Vibrance}`);
});

test("rendering with the fitted sliders moves the shoot toward the reference", () => {
  const w = 120, h = 90;
  const refPx = scene(w, h), shootPx = scene(w, h, 0.6);
  const ref = aggregate([measure(refPx, w, h)]);
  const shoot = aggregate([measure(shootPx, w, h)]);
  const after = aggregate([measure(render(shootPx, w, h, deriveSliders(ref, shoot).values), w, h)]);
  const mean = (hist: number[]) => hist.reduce((a, p, i) => a + p * i, 0);
  const before = Math.abs(mean(shoot.lumHist) - mean(ref.lumHist));
  const now = Math.abs(mean(after.lumHist) - mean(ref.lumHist));
  assert.ok(now < before / 3, `gap before ${before.toFixed(1)}, after ${now.toFixed(1)}`);
});

test("xmp has the generated values and no white balance", () => {
  const { xml, lightroomVersion } = buildXmp("Warm & soft", { Exposure2012: 0.4, Contrast2012: -12 });
  assert.match(xml, /crs:Exposure2012="\+0\.40"/);
  assert.match(xml, /crs:Contrast2012="-12"/);
  assert.match(xml, /Warm &amp; soft/);
  assert.doesNotMatch(xml, /Temperature|crs:Tint|WhiteBalance/);
  assert.match(lightroomVersion, /template v1/);
});
