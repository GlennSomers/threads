// Browser test against a running app and local Supabase (see README, "Tests").
// Signs in with a magic link from the local inbox, checks the empty state, makes a preset
// from two references (the sample reference and a select, so the look is a blend) and three
// selects, checks the panel matches the file (sliders, Color Mixer, colour wheels), checks a
// very different select gets a note, and
// records every network request to prove no image leaves the browser.
// Run: npm run dev in one terminal, then npm run test:e2e
const { chromium } = require("playwright");
const fs = require("fs");
const S = process.env.E2E_OUT || require("os").tmpdir();
const F = require("path").join(__dirname, "../fixtures/sample");
const APP = process.env.APP_URL || "http://localhost:3000";
const MAIL = process.env.MAILPIT_URL || "http://127.0.0.1:54324";
const IMAGE_MAGIC = [Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("\x89PNG", "binary"), Buffer.from("RIFF"), Buffer.from("ftypavif")];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage(process.env.E2E_PHONE ? { ...require("playwright").devices["iPhone 13"], acceptDownloads: true } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // Sign in with the magic link from the local test inbox.
  const email = `shooter${Date.now()}@example.com`;
  await page.goto(`${APP}/login`);
  await page.fill("#email", email);
  await page.click("text=Email me a link");
  await page.waitForSelector("text=Check");
  let link;
  for (let i = 0; i < 20 && !link; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/messages`)).json();
    const msg = list.messages.find((m) => m.To[0].Address === email);
    if (msg) link = (await (await fetch(`${MAIL}/api/v1/message/${msg.ID}`)).json()).Text.match(/https?:\/\/\S+/)[0];
    else await new Promise((r) => setTimeout(r, 400));
  }
  await page.goto(link);
  await page.waitForURL("**/generate");

  // From here on, record every request the page makes.
  const requests = [];
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method(), type: r.resourceType(), ct: r.headers()["content-type"] || "", body: r.postDataBuffer() }));

  // Empty state.
  const emptyChecks = {
    "privacy note": await page.isVisible("text=Your photos never leave this browser."),
    "reference drop zone": await page.isVisible("h2:text-is('References')"),
    "selects drop zone": await page.isVisible("h2:text-is('Selects')"),
    "good reference guide": await page.isVisible("text=What makes a good reference"),
  };
  console.log("EMPTY STATE", emptyChecks);
  await page.screenshot({ path: S + "/empty.png", fullPage: true });

  const inputs = page.locator('input[type="file"]');
  await inputs.nth(0).setInputFiles([F + "/reference.jpg", F + "/select-1.jpg"]);
  await page.waitForSelector("text=reference.jpg");
  console.log("two references in:", await page.locator("ul").first().locator("li").count() === 2);
  await page.locator('input[type="file"]').last().setInputFiles([1, 2, 3].map((i) => `${F}/select-${i}.jpg`));
  await page.waitForSelector("text=select-3.jpg");
  await page.click("text=Work out the sliders");
  await page.waitForSelector("text=What this preset does");
  await page.waitForTimeout(600);
  console.log("preview caption:", await page.isVisible("text=An approximation, Lightroom's own engine will differ."));

  const panel = await page.locator("[data-slider]").evaluateAll((els) => els.map((e) => [e.dataset.slider, e.dataset.value, e.innerText.replace(/\s+/g, " ")]));
  console.log("PANEL");
  for (const [, , t] of panel) console.log("  " + t);
  await page.screenshot({ path: S + "/result.png", fullPage: true });

  const download = async (tag) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("text=Download .xmp preset")]);
    const p = `${S}/${tag}.xmp`;
    await dl.saveAs(p);
    await page.waitForSelector("text=Saved to history.");
    return fs.readFileSync(p, "utf8");
  };
  const xml = await download("sample-preset");
  // Colour wheels show "Hue 35, Sat 30" (or "Sat 0") and are stored under these Camera Raw names.
  const GRADE = {
    shadows: ["SplitToningShadowHue", "SplitToningShadowSaturation"],
    midtones: ["ColorGradeMidtoneHue", "ColorGradeMidtoneSat"],
    highlights: ["SplitToningHighlightHue", "SplitToningHighlightSaturation"],
  };
  const fileValue = (x, key) => (x.match(new RegExp(`crs:${key}="([^"]+)"`)) || [])[1];
  let match = true, rows = 0;
  for (const [key, shown] of panel) {
    rows++;
    if (key.startsWith("mix:")) {
      // Color Mixer rows show "Hue, Sat, Lum" as "+10, -12, 0".
      const b = key.slice(4);
      const got = [`HueAdjustment${b}`, `SaturationAdjustment${b}`, `LuminanceAdjustment${b}`].map((k) => fileValue(xml, k)).join(", ");
      if (got !== shown) { match = false; console.log("MISMATCH", key, shown, got); }
      continue;
    }
    if (GRADE[key]) {
      const [hue, sat] = GRADE[key];
      const m = shown.match(/Hue (\d+), Sat (\d+)/);
      const want = m ? [m[1], m[2]] : ["0", "0"];
      const got = [fileValue(xml, hue), fileValue(xml, sat)];
      if (got.join() !== want.join()) { match = false; console.log("MISMATCH", key, want, got); }
      continue;
    }
    const inFile = fileValue(xml, key);
    if (inFile !== shown) { match = false; console.log("MISMATCH", key, shown, inFile); }
  }
  console.log(`panel matches file for all ${rows} rows (8 sliders, 8 mixer colours, 3 colour wheels):`, match && rows === 19);
  if (rows !== 19) match = false;
  console.log("white balance keys in file:", /Temperature|crs:Tint|WhiteBalance/.test(xml));

  // Undo: switch Whites off, download again, it should be gone from the file.
  await page.click('input[aria-label="Include Whites in the preset"]');
  const xml2 = await download("whites-off");
  console.log("after switching Whites off -> Whites in file:", /Whites2012/.test(xml2), "| others still there:", /Shadows2012/.test(xml2));

  // Same for a colour wheel.
  await page.click('input[aria-label="Include Highlights colour in the preset"]');
  const xml3 = await download("highlights-colour-off");
  console.log("after switching Highlights colour off -> in file:", /SplitToningHighlight/.test(xml3), "| shadow wheel still there:", /SplitToningShadowHue/.test(xml3));

  // Same for a Color Mixer colour.
  await page.click('input[aria-label="Include Oranges in the preset"]');
  const xml4 = await download("oranges-off");
  console.log("after switching Oranges off -> in file:", /AdjustmentOrange/.test(xml4), "| reds still there:", /SaturationAdjustmentRed/.test(xml4));

  // A file with no camera make gets a warning, not a rejection.
  await page.locator('input[type="file"]').last().setInputFiles(F + "/no-camera.jpg");
  await page.waitForSelector("text=no-camera.jpg");
  console.log("no-camera warning shown:", await page.isVisible("text=Phone or edited JPEG: results will be rougher"), "| selects now:", await page.locator("ul li img").count() - 1);
  await page.screenshot({ path: S + "/warning.png", fullPage: false });

  // A select much duller than the rest gets a note under it.
  await page.locator('input[type="file"]').last().setInputFiles(F + "/dull.jpg");
  await page.waitForSelector("text=dull.jpg");
  const notes = await page.locator("[data-outlier]").allInnerTexts();
  console.log("odd select notes:", notes);
  const oddOk = notes.length === 1 && /Much duller than the other selects/.test(notes[0]);
  console.log("only the dull select is flagged:", oddOk);
  if (!oddOk) match = false;

  await page.goto(`${APP}/history`);
  await page.click("summary:has-text('What this preset does')");
  console.log("history shows panel:", await page.isVisible("[data-slider='Exposure2012']"), "| with colour wheels:", await page.isVisible("[data-slider='highlights']"), "| with mixer:", await page.isVisible("[data-slider='mix:Red']"));
  await page.goto(`${APP}/looks`);
  console.log("looks shows the 2-reference look:", await page.isVisible("text=2 references"));
  await page.screenshot({ path: S + "/history2.png", fullPage: true });

  // No request may carry an image.
  const offenders = requests.filter((r) => {
    if (r.url.startsWith("blob:") || r.url.startsWith("data:")) return false; // local, never leaves the browser
    if (/image\//.test(r.ct) || /multipart/.test(r.ct)) return true;
    return r.body && IMAGE_MAGIC.some((m) => r.body.includes(m));
  });
  const outgoing = requests.filter((r) => r.body && r.body.length);
  console.log(`requests recorded: ${requests.length}, with a body: ${outgoing.length}, largest body: ${Math.max(0, ...outgoing.map((r) => r.body.length))} bytes`);
  for (const r of outgoing) console.log(`  ${r.method} ${r.url.replace(/\?.*/, "")} ${r.ct} ${r.body.length}B`);
  console.log("requests carrying an image:", offenders.length);
  const failed = !match || offenders.length > 0 || errors.length > 0 || Object.values(emptyChecks).includes(false);
  if (failed) process.exitCode = 1;
  console.log(failed ? "FAILED" : "ALL CHECKS PASSED");
  console.log("page errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
