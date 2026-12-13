import { test } from "node:test";
import assert from "node:assert/strict";
import { adjust } from "../lib/preset/adjust.ts";
import { panelRows } from "../lib/preset/explain.ts";
import { averageProfiles, measure } from "../lib/preset/measure.ts";
import { CLAMPS, mapSliders, predict } from "../lib/preset/sliders.ts";
import { SLIDER_KEYS, type Profile, type Sliders } from "../lib/preset/types.ts";
import { buildXmp } from "../lib/xmp/index.ts";
import { loadFixture } from "./load-fixture.ts";

const m = (name: string) => {
  const f = loadFixture(name);
  return measure(f.data, f.width, f.height);
};
const sample = () => ({
  ref: m("sample/reference.jpg"),
  shoot: averageProfiles([1, 2, 3].map((i) => m(`sample/select-${i}.jpg`))).average,
});

test("identical reference and shoot: every slider stays at 0", () => {
  const p = m("sample/reference.jpg");
  const s = mapSliders(p, p);
  for (const k of SLIDER_KEYS) assert.equal(s[k], 0, k);
});

test("exactly the eight sliders, nothing for white balance or tint", () => {
  const { ref, shoot } = sample();
  assert.deepEqual(Object.keys(mapSliders(ref, shoot)).sort(), [...SLIDER_KEYS].sort());
});

test("a darker shoot gets positive Exposure, a brighter one negative", () => {
  const base: Profile = { p5: 0.05, p50: 0.45, p95: 0.9, contrast: 0.22, saturation: 0.3 };
  const dark: Profile = { p5: 0.02, p50: 0.3, p95: 0.7, contrast: 0.18, saturation: 0.3 };
  assert.ok(mapSliders(base, dark).Exposure2012 > 0.4);
  assert.ok(mapSliders(dark, base).Exposure2012 < -0.4);
});

test("a duller shoot gets positive Vibrance and Saturation", () => {
  const ref: Profile = { p5: 0.05, p50: 0.45, p95: 0.9, contrast: 0.22, saturation: 0.45 };
  const s = mapSliders(ref, { ...ref, saturation: 0.25 });
  assert.ok(s.Vibrance > 0 && s.Saturation > 0, JSON.stringify(s));
});

test("clamps hold on extreme inputs", () => {
  const black: Profile = { p5: 0, p50: 0.01, p95: 0.02, contrast: 0.005, saturation: 0.03 };
  const white: Profile = { p5: 0.9, p50: 0.97, p95: 1, contrast: 0.4, saturation: 0.95 };
  for (const [a, b] of [[black, white], [white, black]] as const) {
    const s = mapSliders(a, b);
    for (const k of SLIDER_KEYS) assert.ok(Math.abs(s[k]) <= CLAMPS[k], `${k} ${s[k]}`);
  }
});

test("sample shoot: the sliders move every measured number toward the reference", () => {
  const { ref, shoot } = sample();
  const s = mapSliders(ref, shoot);
  const after = predict(shoot, s);
  for (const k of ["p5", "p50", "p95", "saturation"] as const) {
    const before = Math.abs(shoot[k] - ref[k]), now = Math.abs(after[k] - ref[k]);
    assert.ok(now < before, `${k}: gap ${before.toFixed(3)} became ${now.toFixed(3)}`);
  }
  assert.ok(Math.abs(after.p50 - ref.p50) < 0.02, `p50 lands at ${after.p50}, reference ${ref.p50}`);
});

test("the preview applies the same model: a select measured after adjust() lands where predict() says", () => {
  const { ref, shoot } = sample();
  const s = mapSliders(ref, shoot);
  const f = loadFixture("sample/select-1.jpg");
  const before = measure(f.data, f.width, f.height);
  const after = measure(adjust(new Uint8ClampedArray(f.data), s), f.width, f.height);
  const want = predict(before, s);
  assert.ok(Math.abs(after.p50 - want.p50) < 0.01, `p50 ${after.p50} vs ${want.p50}`);
  assert.ok(Math.abs(after.p95 - want.p95) < 0.015, `p95 ${after.p95} vs ${want.p95}`);
});

test("panel text reads as plain English", () => {
  const s: Sliders = { Exposure2012: 0.35, Contrast2012: -12, Highlights2012: -55, Shadows2012: 18, Whites2012: 0, Blacks2012: 30, Vibrance: -8, Saturation: 5 };
  const rows = Object.fromEntries(panelRows(s).map((r) => [r.key, r.text]));
  assert.equal(rows.Shadows2012, "Shadows +18: lifts the dark areas a little");
  assert.equal(rows.Exposure2012, "Exposure +0.35 stops: brightens the whole photo");
  assert.equal(rows.Highlights2012, "Highlights -55: pulls down the bright areas a lot");
  assert.equal(rows.Blacks2012, "Blacks +30: lifts the deepest blacks toward grey");
  assert.match(rows.Whites2012, /^Whites 0: no change/);
});

test("sample shoot: every value in the preset file matches the panel", () => {
  const { ref, shoot } = sample();
  const s = mapSliders(ref, shoot);
  const { xml, lightroomVersion } = buildXmp("Sample & test", s);
  for (const row of panelRows(s)) {
    const shown = row.display.replace(" stops", "");
    const inFile = xml.match(new RegExp(`crs:${row.key}="([^"]+)"`))?.[1];
    assert.equal(inFile, shown, row.key);
  }
  assert.doesNotMatch(xml, /Temperature|crs:Tint|WhiteBalance/);
  assert.match(xml, /crs:Version="16\.0"/);
  assert.match(xml, /Sample &amp; test/);
  assert.match(lightroomVersion, /Lightroom Classic 13\+.*template v2/);
});

test("a switched-off slider is left out of the file", () => {
  const { xml } = buildXmp("x", { Exposure2012: 0.4, Shadows2012: 20 });
  assert.match(xml, /crs:Exposure2012="\+0\.40"/);
  assert.doesNotMatch(xml, /Contrast2012/);
});
