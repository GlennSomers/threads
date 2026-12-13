/**
 * Saves a preset file to the device. Sent as a plain binary download: iPhone Safari reads
 * the XMP type (application/rdf+xml) as an RSS feed and refuses to open it.
 * The link is released a minute later, because Safari reads it after click() returns.
 */
export function saveFile(fileName: string, content: string | Blob) {
  const blob = new Blob([content], { type: "application/octet-stream" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
