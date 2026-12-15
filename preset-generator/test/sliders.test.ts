import { test } from "node:test";
import assert from "node:assert/strict";
import { adjust } from "../lib/preset/adjust.ts";
import { panelRows } from "../lib/preset/explain.ts";
import { averageProfiles, measure } from "../lib/preset/measure.ts";
import { castAt, CLAMPS, GRADE_MAX_SAT, gradeTint, mapGrade, mapSliders, predict, predictCast, satCurve, wheelFor, WHEEL_TINT, ZONE_CENTRE, ZONE_WEIGHT, zeroGrade } from "../lib/preset/sliders.ts";
import { gradeRows } from "../lib/preset/explain.ts";
import { GRADE_CRS, SLIDER_KEYS, ZONES, type Grade, type Profile, type Sliders } from "../lib/preset/types.ts";
import { buildXmp, presetValues } from "../lib/xmp/index.ts";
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
  assert.match(lightroomVersion, /Lightroom Classic 13\+.*template v4/);
});

test("a switched-off slider is left out of the file", () => {
  const { xml } = buildXmp("x", { Exposure2012: 0.4, Shadows2012: 20 });
  assert.match(xml, /crs:Exposure2012="\+0\.40"/);
  assert.doesNotMatch(xml, /Contrast2012/);
});

// ---------------------------------------------------------------------------
// Color Grading
// ---------------------------------------------------------------------------

const ZERO: Sliders = { Exposure2012: 0, Contrast2012: 0, Highlights2012: 0, Shadows2012: 0, Whites2012: 0, Blacks2012: 0, Vibrance: 0, Saturation: 0 };
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** The fixture as is, and tinted with a known grade (no tone change), both measured. */
function tinted(name: string, g: Grade) {
  const f = loadFixture(name);
  return {
    shoot: measure(f.data, f.width, f.height),
    ref: measure(adjust(new Uint8ClampedArray(f.data), ZERO, g), f.width, f.height),
  };
}
const TEAL_ORANGE: Grade = { shadows: { hue: 195, sat: 30 }, midtones: { hue: 0, sat: 0 }, highlights: { hue: 35, sat: 30 } };
const WARM_MIDS: Grade = { shadows: { hue: 0, sat: 0 }, midtones: { hue: 40, sat: 20 }, highlights: { hue: 0, sat: 0 } };

test("grade: identical reference and shoot need no colour", () => {
  const p = m("sample/select-1.jpg");
  assert.deepEqual(mapGrade(p, p, mapSliders(p, p)), zeroGrade());
});

test("grade: a look measured before colour was gives no grade, not a guess", () => {
  const p = m("sample/select-1.jpg");
  const { cast: _, ...old } = p;
  assert.equal(mapGrade(old, p, ZERO), null);
  assert.equal(mapGrade(p, old, ZERO), null);
});

for (const name of ["ramp.png", "sample/select-1.jpg"]) {
  for (const [label, known] of [["teal shadows, orange highlights", TEAL_ORANGE], ["warm midtones", WARM_MIDS]] as const) {
    test(`grade: recovers ${label} put on ${name}`, () => {
      const { ref, shoot } = tinted(name, known);
      const s = mapSliders(ref, shoot);
      const g = mapGrade(ref, shoot, s)!;
      for (const z of ZONES) {
        if (known[z].sat === 0) {
          assert.ok(g[z].sat <= 10, `${z} should stay near 0, got ${JSON.stringify(g[z])}`);
          continue;
        }
        assert.ok(hueGap(g[z].hue, known[z].hue) <= 6, `${z} hue ${g[z].hue}, put on ${known[z].hue}`);
        // Bright pixels clip at white and lose some tint, so strength may come back lower, never higher.
        assert.ok(g[z].sat >= known[z].sat * 0.45 && g[z].sat <= known[z].sat * 1.15, `${z} sat ${g[z].sat}, put on ${known[z].sat}`);
      }
    });
  }
}

test("grade: saturation stays under its cap on a wild reference", () => {
  const { ref, shoot } = tinted("ramp.png", { shadows: { hue: 120, sat: 100 }, midtones: { hue: 300, sat: 100 }, highlights: { hue: 240, sat: 100 } });
  const g = mapGrade(ref, shoot, mapSliders(ref, shoot))!;
  for (const z of ZONES) assert.ok(g[z].sat <= GRADE_MAX_SAT, `${z} ${g[z].sat}`);
});

test("grade: the preview applies the same grade as the model, and moves the tint toward the reference", () => {
  const { ref, shoot } = tinted("sample/select-1.jpg", TEAL_ORANGE);
  const s = mapSliders(ref, shoot);
  const g = mapGrade(ref, shoot, s)!;
  const f = loadFixture("sample/select-1.jpg");
  const after = measure(adjust(new Uint8ClampedArray(f.data), s, g), f.width, f.height);
  // The model leaves tint out of Saturation and Vibrance (see predictCast), so the grade alone
  // is what the preview must match.
  const toneOnly = { ...s, Saturation: 0, Vibrance: 0 };
  const graded = measure(adjust(new Uint8ClampedArray(f.data), toneOnly, g), f.width, f.height);
  const want = predictCast(shoot, toneOnly, g)!;
  for (const z of ZONES) {
    const c = ZONE_CENTRE[z];
    const r = castAt(ref.cast!, c), b = castAt(shoot.cast!, c), a = castAt(after.cast!, c), gr = castAt(graded.cast!, c), w = want[z];
    if (!r || !b || !a || !gr || !w) continue;
    const gap = (p: { x: number; y: number }) => Math.hypot(p.x - r.x, p.y - r.y);
    // Closer, or still within 2% where it already matched (Saturation moves tint a little in the preview;
    // the grade alone, toneOnly, lands within 0.005).
    assert.ok(gap(a) < gap(b) || gap(a) < 0.02, `${z}: tint gap ${gap(b).toFixed(3)} became ${gap(a).toFixed(3)}`);
    // Bright pixels clip at white in the preview and lose some tint. The model doesn't clip.
    const tol = z === "highlights" ? 0.035 : 0.02;
    assert.ok(Math.hypot(gr.x - w.x, gr.y - w.y) < tol, `${z}: preview ${JSON.stringify(gr)} vs model ${JSON.stringify(w)}`);
  }
});

test("grade: panel text reads as plain English", () => {
  const rows = Object.fromEntries(gradeRows(TEAL_ORANGE).map((r) => [r.key, r.text]));
  assert.equal(rows.shadows, "Shadows colour Hue 195, Sat 30: tints the dark areas teal");
  assert.equal(rows.highlights, "Highlights colour Hue 35, Sat 30: tints the bright areas orange");
  assert.match(rows.midtones, /^Midtones colour Sat 0: no change/);
});

test("grade: every wheel in the file matches the panel, a switched-off wheel is left out", () => {
  const { ref, shoot } = tinted("sample/select-1.jpg", TEAL_ORANGE);
  const s = mapSliders(ref, shoot);
  const g = mapGrade(ref, shoot, s)!;
  const { xml } = buildXmp("Graded", presetValues(s, g, new Set()));
  for (const row of gradeRows(g)) {
    assert.equal(xml.match(new RegExp(`crs:${GRADE_CRS[row.key].sat}="([^"]+)"`))?.[1], String(row.sat), row.key);
    assert.equal(xml.match(new RegExp(`crs:${GRADE_CRS[row.key].hue}="([^"]+)"`))?.[1], String(row.sat ? row.hue : 0), row.key);
  }
  assert.doesNotMatch(xml, /Temperature|crs:Tint|WhiteBalance|ColorGradeBlending|SplitToningBalance/);

  const { xml: noShadows } = buildXmp("Graded", presetValues(s, g, new Set(["shadows", "Exposure2012"])));
  assert.doesNotMatch(noShadows, /SplitToningShadow|Exposure2012/);
  assert.match(noShadows, /SplitToningHighlightHue/);
});

test("grade: no grade (old look) writes no Color Grading keys", () => {
  const { xml } = buildXmp("Old look", presetValues(ZERO, null, new Set()));
  assert.doesNotMatch(xml, /SplitToning|ColorGrade/);
});

test("a white frame or black bars around a photo are not measured", () => {
  const f = loadFixture("sample/select-1.jpg");
  const plain = measure(f.data, f.width, f.height);
  for (const [colour, pad] of [[255, 20], [0, 60]] as const) {
    const w = f.width + 2 * pad, h = f.height + 2 * pad;
    const framed = new Uint8ClampedArray(w * h * 4).fill(colour);
    for (let y = 0; y < f.height; y++) framed.set(f.data.subarray(y * f.width * 4, (y + 1) * f.width * 4), ((y + pad) * w + pad) * 4);
    for (let i = 3; i < framed.length; i += 4) framed[i] = 255;
    const p = measure(framed, w, h);
    for (const k of ["p5", "p50", "p95", "contrast", "saturation"] as const) assert.ok(Math.abs(p[k] - plain[k]) < 0.002, `${colour} frame: ${k} ${p[k]} vs ${plain[k]}`);
  }
});

test("a shoot whose tones already match gets no tone sliders fighting each other", () => {
  // Glenn's 3 references and 4 selects (Dec 2026): almost the same tones. The old step-by-step
  // solve set Contrast +50 and cancelled it with Highlights -30, Whites -25, Shadows +16, Blacks +11.
  const ref: Profile = { p5: 0.0471, p50: 0.3798, p95: 0.8351, contrast: 0.2593, saturation: 0.411 };
  const shoot: Profile = { p5: 0.0482, p50: 0.3902, p95: 0.8451, contrast: 0.2557, saturation: 0.376 };
  const s = mapSliders(ref, shoot);
  for (const k of ["Contrast2012", "Highlights2012", "Shadows2012", "Whites2012", "Blacks2012"] as const)
    assert.ok(Math.abs(s[k]) <= 5, `${k} ${s[k]}`);
  assert.ok(Math.abs(s.Exposure2012) <= 0.15, `Exposure ${s.Exposure2012}`);
});

test("Vibrance down follows Lightroom: -50 halves faint colours and takes strong ones to about x0.63", () => {
  const s: Sliders = { Exposure2012: 0, Contrast2012: 0, Highlights2012: 0, Shadows2012: 0, Whites2012: 0, Blacks2012: 0, Vibrance: -50, Saturation: 0 };
  assert.ok(Math.abs(satCurve(0.1, s) / 0.1 - 0.5) < 0.03);
  assert.ok(Math.abs(satCurve(0.7, s) / 0.7 - 0.63) < 0.03);
});

test("Color Grading hues bend the way Lightroom's do (its wheels live in ProPhoto)", () => {
  // Lightroom, one wheel at a time on a phone photo: where each wheel hue landed on screen.
  const landed: [string, number, number][] = [["midtones", 110, 124], ["highlights", 210, 194], ["highlights", 223, 207]];
  for (const [zone, hue, seen] of landed) {
    const g = { ...zeroGrade(), [zone]: { hue, sat: 30 } } as Grade;
    const t = gradeTint(zone === "midtones" ? 0.5 : 0.85, g);
    const angle = ((Math.atan2(t.y, t.x) * 180) / Math.PI + 360) % 360;
    assert.ok(Math.abs(angle - seen) <= 6, `wheel ${hue} lands at ${angle.toFixed(0)}, Lightroom ${seen}`);
  }
  // Picking a wheel for a tint gives back the hue that makes it.
  for (const h of [0, 34, 72, 110, 180, 223, 300]) assert.equal(wheelFor(WHEEL_TINT[h].x, WHEEL_TINT[h].y).hue, h);
  // The highlights wheel rises late: about a third of its tint at 0.55.
  assert.ok(Math.abs(ZONE_WEIGHT.highlights(0.55) - 0.36) < 0.05);
});
