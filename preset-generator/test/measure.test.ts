import { test } from "node:test";
import assert from "node:assert/strict";
import { averageProfiles, measure } from "../lib/preset/measure.ts";
import { loadFixture } from "./load-fixture.ts";

const m = (name: string) => {
  const f = loadFixture(name);
  return measure(f.data, f.width, f.height);
};
const near = (a: number, b: number, tol: number, what: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${what}: got ${a}, expected ${b} ± ${tol}`);

test("flat grey: every percentile at 50%, no spread, no colour", () => {
  const p = m("grey-128.png");
  for (const k of ["p5", "p50", "p95"] as const) near(p[k], 128 / 255, 0.002, k);
  near(p.contrast, 0, 1e-6, "contrast");
  near(p.saturation, 0, 1e-6, "saturation");
});

test("black-to-white ramp: percentiles land at 5, 50 and 95%", () => {
  const p = m("ramp.png");
  near(p.p5, 0.05, 0.01, "p5");
  near(p.p50, 0.5, 0.01, "p50");
  near(p.p95, 0.95, 0.01, "p95");
  near(p.contrast, 0.2898, 0.005, "contrast (std of an even ramp)");
});

test("pure red: full saturation, Rec. 709 luminance", () => {
  const p = m("red.png");
  near(p.saturation, 1, 1e-6, "saturation");
  near(p.p50, (0.2126 * 200) / 255, 0.002, "p50");
});

test("half black, half white: widest possible spread", () => {
  const p = m("half-black-white.png");
  near(p.p5, 0, 0.002, "p5");
  near(p.p95, 1, 0.002, "p95");
  near(p.contrast, 0.5, 0.001, "contrast");
  near(p.saturation, 0, 1e-6, "saturation (black pixels skipped, white has none)");
});

test("only the five numbers come back", () => {
  assert.deepEqual(Object.keys(m("ramp.png")).sort(), ["contrast", "p5", "p50", "p95", "saturation"]);
});

test("selects average into one shoot profile, each photo counting equally", () => {
  const a = m("grey-128.png"), b = m("ramp.png");
  const shoot = averageProfiles([a, b]);
  assert.equal(shoot.count, 2);
  near(shoot.average.p50, (a.p50 + b.p50) / 2, 1e-4, "p50");
  near(shoot.average.contrast, (a.contrast + b.contrast) / 2, 1e-4, "contrast");
  assert.throws(() => averageProfiles([]));
});

test("sample shoot: the reference is brighter, flatter at the bottom and more muted than the selects", () => {
  const ref = m("sample/reference.jpg");
  const shoot = averageProfiles([1, 2, 3].map((i) => m(`sample/select-${i}.jpg`))).average;
  assert.ok(ref.p50 > shoot.p50, `p50 ${ref.p50} vs ${shoot.p50}`);
  assert.ok(ref.p5 > shoot.p5, `p5 ${ref.p5} vs ${shoot.p5}`);
  assert.ok(ref.saturation < shoot.saturation, `saturation ${ref.saturation} vs ${shoot.saturation}`);
});
