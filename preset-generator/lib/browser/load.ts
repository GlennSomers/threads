"use client";
// Reads photos in the browser. Nothing here sends pixels anywhere.
import exifr from "exifr";
import type { CameraInfo } from "@/lib/analysis/types";

export const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
export const MEASURE_SIZE = 512;
export const PREVIEW_SIZE = 1200;

export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** EXIF numbers can arrive as a number, a [numerator, denominator] pair or a string. */
function num(v: unknown): number | undefined {
  if (Array.isArray(v) && v.length === 2) return v[1] ? Number(v[0]) / Number(v[1]) : undefined;
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined;
}

export async function readCamera(file: File): Promise<CameraInfo> {
  try {
    const t = await exifr.parse(file, ["Make", "Model", "LensModel", "ISO", "ExposureTime", "FNumber", "FocalLength"]);
    if (!t) return {};
    return {
      make: t.Make?.trim(),
      model: t.Model?.trim(),
      lens: t.LensModel?.trim(),
      iso: num(t.ISO),
      exposureTime: num(t.ExposureTime),
      fNumber: num(t.FNumber),
      focalLength: num(t.FocalLength),
    };
  } catch {
    return {};
  }
}

/** Decodes a photo and draws it no larger than `maxSide` on its long edge. */
export async function readPixels(file: File, maxSide: number): Promise<Pixels> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

export function cameraLine(c: CameraInfo) {
  const parts: string[] = [];
  const body = [c.make, c.model].filter(Boolean).join(" ").replace(/^(\w+) \1 /i, "$1 ");
  if (body) parts.push(body);
  if (c.focalLength) parts.push(`${Math.round(c.focalLength)}mm`);
  if (c.fNumber) parts.push(`f/${Math.round(c.fNumber * 10) / 10}`);
  if (c.exposureTime) parts.push(c.exposureTime >= 1 ? `${c.exposureTime}s` : `1/${Math.round(1 / c.exposureTime)}s`);
  if (c.iso) parts.push(`ISO ${c.iso}`);
  return parts.join(" · ");
}
