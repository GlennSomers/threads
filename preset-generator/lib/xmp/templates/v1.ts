// Preset template v1. Never edit a template once it has shipped: add v2 instead, so every
// stored generation can still be rebuilt exactly as it was downloaded.
//
// Targets Lightroom Classic 10+ and Lightroom (cloud) 4+, Camera Raw 13+, process version 11.
// No white balance keys (Temperature, Tint, WhiteBalance) on purpose: the preset leaves them alone.

export const TEMPLATE_VERSION = "v1";
export const LIGHTROOM_VERSION = "crs 15.0 / PV2012 (process 11.0) / template v1";

export const KEYS = [
  "Exposure2012", "Contrast2012", "Highlights2012", "Shadows2012", "Whites2012", "Blacks2012",
  "Clarity2012", "Vibrance", "Saturation",
  "HueAdjustmentRed", "HueAdjustmentOrange", "HueAdjustmentYellow", "HueAdjustmentGreen",
  "HueAdjustmentAqua", "HueAdjustmentBlue", "HueAdjustmentPurple", "HueAdjustmentMagenta",
  "SaturationAdjustmentRed", "SaturationAdjustmentOrange", "SaturationAdjustmentYellow", "SaturationAdjustmentGreen",
  "SaturationAdjustmentAqua", "SaturationAdjustmentBlue", "SaturationAdjustmentPurple", "SaturationAdjustmentMagenta",
  "LuminanceAdjustmentRed", "LuminanceAdjustmentOrange", "LuminanceAdjustmentYellow", "LuminanceAdjustmentGreen",
  "LuminanceAdjustmentAqua", "LuminanceAdjustmentBlue", "LuminanceAdjustmentPurple", "LuminanceAdjustmentMagenta",
  "ColorGradeShadowHue", "ColorGradeShadowSat", "ColorGradeHighlightHue", "ColorGradeHighlightSat",
  "PostCropVignetteAmount",
] as const;

// Fixed values the template always writes next to the generated ones.
const FIXED: Record<string, string> = {
  ColorGradeMidtoneHue: "0",
  ColorGradeMidtoneSat: "0",
  ColorGradeShadowLum: "0",
  ColorGradeHighlightLum: "0",
  ColorGradeMidtoneLum: "0",
  ColorGradeGlobalHue: "0",
  ColorGradeGlobalSat: "0",
  ColorGradeGlobalLum: "0",
  ColorGradeBlending: "50",
  SplitToningBalance: "0",
  PostCropVignetteMidpoint: "50",
  PostCropVignetteFeather: "50",
  PostCropVignetteRoundness: "0",
  PostCropVignetteStyle: "1",
  PostCropVignetteHighlightContrast: "0",
};

const SIGNED_ONLY = new Set(["ColorGradeShadowHue", "ColorGradeHighlightHue", "ColorGradeShadowSat", "ColorGradeHighlightSat"]);

function fmt(key: string, v: number) {
  if (key === "Exposure2012") return (v >= 0 ? "+" : "") + v.toFixed(2);
  const r = Math.round(v);
  if (SIGNED_ONLY.has(key)) return String(r);
  return (r > 0 ? "+" : "") + r;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderV1(opts: { name: string; uuid: string; values: Record<string, number> }) {
  const attrs = [
    ...KEYS.map((k) => `   crs:${k}="${fmt(k, opts.values[k] ?? 0)}"`),
    ...Object.entries(FIXED).map(([k, v]) => `   crs:${k}="${v}"`),
  ].join("\n");
  const name = esc(opts.name);
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 7.0-c000 1.000000, 0000/00/00-00:00:00        ">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   crs:PresetType="Normal"
   crs:Cluster=""
   crs:UUID="${opts.uuid}"
   crs:SupportsAmount="False"
   crs:SupportsColor="True"
   crs:SupportsMonochrome="False"
   crs:SupportsHighDynamicRange="True"
   crs:SupportsNormalDynamicRange="True"
   crs:SupportsSceneReferred="True"
   crs:SupportsOutputReferred="True"
   crs:CameraModelRestriction=""
   crs:Copyright=""
   crs:ContactInfo=""
   crs:Version="15.0"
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
     <rdf:li xml:lang="x-default">Made by Lightroom Preset Generator. Template v1.</rdf:li>
    </rdf:Alt>
   </crs:Description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
`;
}
