import { readFileSync } from "node:fs";
import pngjs from "pngjs";
import jpeg from "jpeg-js";

/** Decodes a fixture to RGBA bytes, as a canvas would give them. */
export function loadFixture(name: string) {
  const buf = readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
  if (name.endsWith(".png")) {
    const png = pngjs.PNG.sync.read(buf);
    return { data: new Uint8Array(png.data), width: png.width, height: png.height };
  }
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  return { data: new Uint8Array(img.data), width: img.width, height: img.height };
}
