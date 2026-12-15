import { test } from "node:test";
import assert from "node:assert/strict";
import { adjust } from "../lib/preset/adjust.ts";
import { mixRows } from "../lib/preset/explain.ts";
import { averageProfiles, measure, profileVersion } from "../lib/preset/measure.ts";
import { findOutliers, outlierText } from "../lib/preset/outliers.ts";
import {
  bandWeights, castAt, mapGrade, mixSatGain, mapMix, mapSliders, MIX_CLAMP, predictCast, predictMix, ZONE_CENTRE, zeroGrade, zeroMix,
} from "../lib/preset/sliders.ts";
import { BANDS, mixCrs, ZONES, type Band, type MixAdjust, type Profile, type Sliders } from "../lib/preset/types.ts";
import { buildXmp, mixOffKey, presetValues } from "../lib/xmp/index.ts";
import { loadFixture } from "./load-fixture.ts";

const ZERO: Sliders = { Exposure2012: 0, Contrast2012: 0, Highlights2012: 0, Shadows2012: 0, Whites2012: 0, Blacks2012: 0, Vibrance: 0, Saturation: 0 };
const m = (name: string) => {
  const f = loadFixture(name);
  return measure(f.data, f.width, f.height);
};
const only = (b: Band, a: { hue: number; sat: number; lum: number }): MixAdjust => ({ ...zeroMix(), [b]: a });
/** The fixture, and the fixture with a known Color Mixer put on it by the preview. */
function mixed(name: string, mix: MixAdjust) {
  const f = loadFixture(name);
  return { before: measure(f.data, f.width, f.height), after: measure(adjust(new Uint8ClampedArray(f.data), ZERO, null, mix), f.width, f.height) };
}

test("mix: pure red sits wholly in Red, greys in no range", () => {
  const red = m("red.png").mix!;
  assert.equal(red.cover[0], 1, "every pixel, at full saturation");
  assert.equal(red.sat[0], 1);
  assert.equal(red.hue[0], 0);
  for (let i = 1; i < BANDS.length; i++) assert.equal(red.cover[i], 0, BANDS[i]);
  assert.ok(m("ramp.png").mix!.cover.every((c) => c === 0));
});

test("mix: a hue between two ranges counts toward both, adding to 1", () => {
  const w = bandWeights(40); // halfway between Orange (30) and Yellow (50)
  assert.deepEqual(w.map((x) => [BANDS[x.band], x.weight]), [["Orange", 0.5], ["Yellow", 0.5]]);
  for (let h = 0; h < 360; h += 7) assert.ok(Math.abs(bandWeights(h).reduce((a, x) => a + x.weight, 0) - 1) < 1e-9, `hue ${h}`);
  assert.deepEqual(bandWeights(350).map((x) => BANDS[x.band]), ["Magenta", "Red"]);
});

test("mix: a change in the tone sliders alone needs no mixer", () => {
  const f = loadFixture("sample/select-1.jpg");
  const before = measure(f.data, f.width, f.height);
  const known: Sliders = { ...ZERO, Exposure2012: -0.4, Contrast2012: 25, Highlights2012: -20, Shadows2012: 30 };
  const after = measure(adjust(new Uint8ClampedArray(f.data), known), f.width, f.height);
  const mix = mapMix(after, before, mapSliders(after, before))!;
  // The tone sliders change colour strength as Lightroom's do (toneSatAt), and the solve can land
  // on a different mix of them that gives the same tones, so a colour may be left a few points off.
  // A lift needs a bigger slider than a cut (MIX_UP), so the check is on the change it makes.
  for (const b of BANDS) {
    if (!mix[b]) continue;
    assert.equal(mix[b]!.hue, 0, `${b} hue`);
    assert.ok(Math.abs(mixSatGain(mix[b]!.sat, 0.4)) <= 10, `${b} sat ${mix[b]!.sat}`);
    assert.equal(mix[b]!.lum, 0, `${b} lum`);
  }
});

test("mix: identical reference and shoot need no mixer", () => {
  const p = m("sample/select-1.jpg");
  const mix = mapMix(p, p, ZERO)!;
  for (const b of BANDS) if (mix[b]) assert.deepEqual(mix[b], { hue: 0, sat: 0, lum: 0 }, b);
});

test("mix: a look measured before the mixer gives none, and the file gets no mixer keys", () => {
  const p = m("sample/select-1.jpg");
  const { mix: _, ...old } = p;
  assert.equal(mapMix(old, p, ZERO), null);
  assert.equal(mapMix(p, old, ZERO), null);
  const { xml } = buildXmp("Old look", presetValues(ZERO, null, new Set(), null));
  assert.doesNotMatch(xml, /HueAdjustment|SaturationAdjustment|LuminanceAdjustment/);
});

test("mix: a colour missing from either photo is left alone", () => {
  const p = m("sample/select-1.jpg");
  const mix = mapMix(m("red.png"), p, ZERO)!;
  for (const b of BANDS.filter((b) => b !== "Red")) assert.equal(mix[b], null, b);
  assert.ok(mix.Red, "red is in both");
});

for (const [band, known] of [
  ["Green", { hue: 0, sat: 30, lum: 0 }],
  ["Aqua", { hue: 0, sat: -30, lum: 0 }],
  ["Yellow", { hue: 20, sat: 0, lum: 0 }],
] as const) {
  test(`mix: recovers ${band} ${JSON.stringify(known)} put on a photo`, () => {
    const { before, after } = mixed("sample/select-1.jpg", only(band, known));
    const got = mapMix(after, before, ZERO)!;
    // Where a photo's pixels sit between two ranges, it can't tell their sliders apart: the
    // change may come back shared with a neighbour. What must hold is the effect: with the
    // recovered mixer, every range of the photo lands where the known one put it.
    const want = predictMix(before, ZERO, got)!;
    BANDS.forEach((b, i) => {
      if (!got[b]) return;
      assert.ok(Math.abs(want[i].sat - after.mix!.sat[i]) < 0.03, `${b} sat: model ${want[i].sat.toFixed(3)}, put on ${after.mix!.sat[i]}`);
      assert.ok(Math.abs(want[i].hue - after.mix!.hue[i]) < 3, `${b} hue: model ${want[i].hue.toFixed(1)}, put on ${after.mix!.hue[i]}`);
    });
    // And the slider named moves the right way: it, with whatever it shares with its
    // neighbours, adds up to most of the amount.
    const i = BANDS.indexOf(band), n = BANDS.length;
    for (const k of ["hue", "sat"] as const) {
      if (!known[k]) continue;
      const near = [i - 1, i, i + 1].reduce((acc, j) => acc + (got[BANDS[(j + n) % n]]?.[k] ?? 0), 0);
      assert.ok(got[band]![k] * Math.sign(known[k]) > 0, `${band} ${k}: got ${got[band]![k]}, put on ${known[k]}`);
      assert.ok(near * Math.sign(known[k]) >= Math.abs(known[k]) * 0.6, `${band} ${k}: with neighbours ${near}, put on ${known[k]}`);
    }
  });
}

test("mix: every slider stays inside its limit on a wild reference", () => {
  const ref = m("sample/reference.jpg"), shoot = m("red.png");
  const mix = mapMix(shoot, ref, ZERO)!;
  for (const b of BANDS) if (mix[b]) {
    for (const k of ["hue", "sat"] as const) assert.ok(Math.abs(mix[b]![k]) <= MIX_CLAMP[k], `${b} ${k}`);
    assert.equal(mix[b]!.lum, 0, `${b} luminance is left at 0`);
  }
});

test("mix: Color Grading counts the mixer's change to the tint, the preview agrees with the model", () => {
  const mix: MixAdjust = { ...zeroMix(), Orange: { hue: 0, sat: 40, lum: 0 }, Yellow: { hue: 0, sat: 40, lum: 0 }, Green: { hue: 0, sat: 40, lum: 0 } };
  const { before, after } = mixed("sample/select-1.jpg", mix);
  const want = predictCast(before, ZERO, zeroGrade(), mix)!;
  for (const z of ZONES) {
    const got = castAt(after.cast!, ZONE_CENTRE[z]), w = want[z];
    if (!got || !w) continue;
    assert.ok(Math.hypot(got.x - w.x, got.y - w.y) < 0.03, `${z}: preview ${JSON.stringify(got)} vs model ${JSON.stringify(w)}`);
  }
  // With the mixer already making the colours richer, the wheels have little left to add.
  const g = mapGrade(after, before, ZERO, mapMix(after, before, ZERO))!;
  for (const z of ZONES) assert.ok(g[z].sat <= 10, `${z} ${JSON.stringify(g[z])}`);
});

test("mix: panel text reads as plain English", () => {
  const rows = Object.fromEntries(mixRows({ ...zeroMix(), Orange: { hue: 10, sat: -12, lum: 25 }, Blue: { hue: 0, sat: 0, lum: 0 } }).map((r) => [r.key, r.text]));
  assert.equal(rows.Orange, "Oranges +10, -12, +25: turns them toward yellow a little, mutes them a little, brightens them");
  assert.equal(rows.Blue, "Blues 0, 0, 0: no change, the shoot already matches here");
  assert.equal(rows.Green, "Greens 0, 0, 0: not in both photos, so left at 0");
});

test("mix: every colour in the file matches the panel, a switched-off colour is left out", () => {
  const ref = m("sample/reference.jpg"), shoot = averageProfiles([1, 2, 3].map((i) => m(`sample/select-${i}.jpg`))).average;
  const s = mapSliders(ref, shoot), mix = mapMix(ref, shoot, s)!;
  const { xml } = buildXmp("Mixed", presetValues(s, mapGrade(ref, shoot, s, mix), new Set(), mix));
  const val = (k: string) => Number(xml.match(new RegExp(`crs:${k}="([^"]+)"`))?.[1]);
  for (const row of mixRows(mix)) {
    const k = mixCrs(row.key);
    assert.equal([val(k.hue), val(k.sat), val(k.lum)].map((v) => (v > 0 ? "+" : "") + v).join(", "), row.display, row.key);
  }
  const { xml: noOrange } = buildXmp("Mixed", presetValues(s, null, new Set([mixOffKey("Orange")]), mix));
  assert.doesNotMatch(noOrange, /AdjustmentOrange/);
  assert.match(noOrange, /SaturationAdjustmentYellow/);
});

test("several references average into one look, version 4 only when every photo has the mixer", () => {
  const a = m("sample/reference.jpg"), b = m("sample/select-1.jpg");
  const set = averageProfiles([a, b]);
  assert.equal(set.version, 4);
  assert.ok(Math.abs(set.average.saturation - (a.saturation + b.saturation) / 2) < 1e-4);
  const { mix: _, ...old } = b;
  assert.equal(profileVersion([a, old]), 3);
});

test("outliers: a grey photo among colourful ones is flagged, a matching set is not", () => {
  const sel = [1, 2, 3].map((i) => m(`sample/select-${i}.jpg`));
  assert.deepEqual(findOutliers(sel), [null, null, null]);
  const grey: Profile = { ...sel[0], saturation: sel[0].saturation * 0.4 };
  const flags = findOutliers([...sel, grey]);
  assert.deepEqual(flags.slice(0, 3), [null, null, null]);
  assert.equal(flags[3]?.difference, "duller");
  assert.equal(
    outlierText(flags[3]!, "selects"),
    "Much duller than the other selects, so the preset won't suit it. Leave it out, or make a separate preset for it.",
  );
  assert.deepEqual(findOutliers([sel[0], grey]), [null, null], "two photos: neither is the odd one out");
});
