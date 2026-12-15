// Preset template v4: Lightroom Classic 13 or later (Camera Raw 16), process version 2012 (PV 11).
// Never edit a template once it has shipped: add v5 instead, so every stored generation can be
// rebuilt exactly as it was downloaded.
//
// Writes the eight Basic-panel sliders, the Color Mixer (hue, saturation and luminance for each of
// the eight colour ranges) and the three Color Grading wheels (shadows, midtones, highlights: hue
// and saturation each) the Generator works out, under their standard Camera Raw names. Blending, Balance and the wheels' luminance are not written, so they stay as they are.
// No Temperature, Tint or WhiteBalance: the preset leaves white balance alone.
// A slider or wheel the user switched off is left out, so the preset doesn't touch it at all.

import { BANDS, GRADE_CRS, SLIDER_KEYS, ZONES, mixCrs } from "../../preset/types.ts";
import { formatValue } from "../../preset/explain.ts";

export const TEMPLATE_VERSION = "v4";
export const LIGHTROOM_VERSION = "Lightroom Classic 13+ / Camera Raw 16.0 / PV2012 (11.0) / template v4";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const GRADE_KEYS = ZONES.flatMap((z) => [GRADE_CRS[z].hue, GRADE_CRS[z].sat]);
// Lightroom's own order: every range's hue, then every saturation, then every luminance.
const MIX_KEYS = (["hue", "sat", "lum"] as const).flatMap((k) => BANDS.map((b) => mixCrs(b)[k]));
const signed = (v: number) => (Math.round(v) > 0 ? "+" : "") + Math.round(v);

export function renderV4(opts: { name: string; uuid: string; values: Record<string, number> }) {
  const basic = SLIDER_KEYS.filter((k) => opts.values[k] !== undefined).map((k) => `   crs:${k}="${formatValue(k, opts.values[k])}"`);
  const mix = MIX_KEYS.filter((k) => opts.values[k] !== undefined).map((k) => `   crs:${k}="${signed(opts.values[k])}"`);
  const grade = GRADE_KEYS.filter((k) => opts.values[k] !== undefined).map((k) => `   crs:${k}="${Math.round(opts.values[k])}"`);
  const attrs = [...basic, ...mix, ...grade].join("\n");
  const name = esc(opts.name);
  return `<?xml version="1.0" encoding="UTF-8"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 7.0-c000 1.000000, 0000/00/00-00:00:00        ">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   crs:PresetType="Normal"
   crs:Cluster=""
   crs:UUID="${opts.uuid}"
   crs:SupportsAmount="False"
   crs:SupportsColor="True"
   crs:SupportsMonochrome="True"
   crs:SupportsHighDynamicRange="True"
   crs:SupportsNormalDynamicRange="True"
   crs:SupportsSceneReferred="True"
   crs:SupportsOutputReferred="True"
   crs:RequiresRGBTables="False"
   crs:CameraModelRestriction=""
   crs:Copyright=""
   crs:ContactInfo=""
   crs:Version="16.0"
   crs:ProcessVersion="11.0"
${attrs}
   crs:HasSettings="True">
   <crs:Name>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">${name}</rdf:li>
    </rdf:Alt>
   </crs:Name>
   <crs:ShortName>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"/>
    </rdf:Alt>
   </crs:ShortName>
   <crs:SortName>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"/>
    </rdf:Alt>
   </crs:SortName>
   <crs:Group>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">Preset Generator</rdf:li>
    </rdf:Alt>
   </crs:Group>
   <crs:Description>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">Made by Lightroom Preset Generator, template v4. Gets close to the reference, not an exact match. Colour comes from the Color Mixer and Color Grading. White balance and tint are left alone.</rdf:li>
    </rdf:Alt>
   </crs:Description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
`;
}
