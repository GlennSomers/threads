// Everything here is plain numbers. No pixels leave the browser.

export const BANDS = ["Red", "Orange", "Yellow", "Green", "Aqua", "Blue", "Purple", "Magenta"] as const;
export type Band = (typeof BANDS)[number];
// Lightroom's HSL band centres, in degrees.
export const BAND_CENTRES = [0, 30, 60, 120, 180, 240, 270, 300];

export type BandStats = {
  weight: number; // share of the image's pixels that fall in this colour band
  sat: number; // mean HSV saturation of those pixels, 0..1
  lum: number; // mean luma of those pixels, 0..1
  hue: number; // mean hue in degrees
};

export type ZoneStats = { r: number; g: number; b: number; weight: number };

export type CameraInfo = {
  make?: string;
  model?: string;
  lens?: string;
  iso?: number;
  exposureTime?: number;
  fNumber?: number;
  focalLength?: number;
};

export type ImageStats = {
  lumHist: number[]; // 256 bins, normalised to sum 1
  satHist: number[]; // 64 bins, normalised to sum 1
  bands: BandStats[]; // in BANDS order
  zones: { shadows: ZoneStats; mids: ZoneStats; highlights: ZoneStats };
  centreHist: number[]; // 64-bin luma histogram of the middle of the frame, sums to 1
  edgeHist: number[]; // 64-bin luma histogram of the corners and edges, sums to 1
  localContrast: number; // mean distance of each pixel from its blurred neighbourhood
};

export type LookStats = ImageStats & {
  version: 1;
  imageCount: number;
  cameras: CameraInfo[];
};

export type SliderNote = { key: string; label: string; value: number; text: string };

export type SliderResult = {
  modelVersion: 1;
  values: Record<string, number>; // Lightroom crs keys, e.g. Exposure2012
  notes: SliderNote[];
};
