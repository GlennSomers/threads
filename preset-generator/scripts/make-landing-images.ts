// Builds the landing page's before and after with the Generator's own code.
// 1. Flattens a street photo into a dull, straight-out-of-camera "before".
// 2. Measures it and a reference photo, maps the difference to sliders (lib/preset/sliders.ts).
// 3. Applies those sliders with the preview model (lib/preset/adjust.ts) to make the "after".
// The slider values land in lib/landing/sample.json, so the list on the page matches the photo.
//
// Sources (Unsplash, free licence), downloaded to a folder you pass in:
//   street.jpg    https://images.unsplash.com/photo-1449824913935-59a10b8d2000?w=1600&q=82&fm=jpg
//   reference.jpg https://images.unsplash.com/photo-1480714378408-67cf0d13bc1b?w=1200&q=82&fm=jpg
// Run: node --experimental-strip-types scripts/make-landing-images.ts <source-folder>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { measure } from "../lib/preset/measure.ts";
import { mapSliders } from "../lib/preset/sliders.ts";
import { adjust } from "../lib/preset/adjust.ts";

const src = process.argv[2];
if (!src) throw new Error("Pass the folder with street.jpg and reference.jpg");
const read = (f: string) => jpeg.decode(readFileSync(join(src, f)), { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });

const street = read("street.jpg");
const before = new Uint8ClampedArray(street.data.length);
for (let i = 0; i < street.data.length; i += 4) {
  const [r, g, b] = [street.data[i], street.data[i + 1], street.data[i + 2]].map((c) => c / 255);
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Flat and grey: squeeze the tones, lift the blacks, pull the colour down.
  const flat = (c: number) => 0.1 + 0.62 * (y + 0.6 * (c - y));
  before[i] = flat(r) * 255; before[i + 1] = flat(g) * 255; before[i + 2] = flat(b) * 255; before[i + 3] = 255;
}

const reference = read("reference.jpg");
const refProfile = measure(reference.data, reference.width, reference.height);
const shootProfile = measure(before, street.width, street.height);
const sliders = mapSliders(refProfile, shootProfile);
const after = adjust(before, sliders);

const write = (name: string, data: Uint8ClampedArray) =>
  writeFileSync(`public/landing/${name}`, jpeg.encode({ data, width: street.width, height: street.height }, 80).data);
write("before.jpg", before);
write("after.jpg", after);
writeFileSync("lib/landing/sample.json", JSON.stringify({ sliders, reference: refProfile, shoot: shootProfile }, null, 2) + "\n");
console.log(sliders);
