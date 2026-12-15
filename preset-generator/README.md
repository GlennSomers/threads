# Lightroom Preset Generator

Pick a reference look and a few photos from a shoot. Get a Lightroom preset (`.xmp`) whose sliders are worked out from how the images differ, with a plain-English line for each slider.

Photos are read in the browser and never uploaded. Only the numbers measured from them (histograms, colour averages, edge and centre brightness) are saved.

## How it works

1. **Measure** (`lib/preset/measure.ts`). Each photo is drawn to a canvas at 512px and measured. Five numbers are kept: luminance at the 5th, 50th and 95th percentiles, the spread of luminance (standard deviation) as contrast, and mean saturation. Plus the average tint at ten brightness levels (30 small numbers), for Color Grading, and for each of the Color Mixer's eight colour ranges its share of the photo, average hue, saturation and luminance (each pixel weighted by its saturation, near-greys left out). A plain white or black frame (an export border, or the bars in a screenshot) is trimmed off first. The pixels are dropped. The references (1 to 5) are averaged into one look, and the selects (3 to 8) into one shoot profile. Several references in one style, from different scenes, separate the look from the scene. A photo far from the rest of its set (much duller, darker, flatter, or a different colour, `lib/preset/outliers.ts`) gets a note under it: a preset is one set of numbers for the average, so it won't suit that photo. Camera data is read with `exifr`. A file with no camera make gets a warning, not a rejection.
2. **Map** (`lib/preset/sliders.ts`). One documented file holds every formula and clamp. It turns the gap between the reference and the shoot into Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Vibrance and Saturation. What each of these does to each tone is measured from Lightroom, one slider at a time on a phone photo, including the colour strength that Exposure, Contrast, Whites and Blacks change on the way. The six tone sliders are solved together as the smallest set of moves that lands the darks, middle, brights and spread on the reference, so sliders don't cancel each other out (an earlier version set Contrast +50 and took it back with the other four). Then the gap in each colour into the Color Mixer: hue and saturation for each colour range that covers enough of both photos (a range under 4% of either photo is scaled down, to nothing at 1%: a sliver of colour says little about the look, but its slider reaches every faint colour near it), solved together because neighbouring ranges share pixels. Luminance per colour stays at 0: it mostly says what the colour belongs to, and in testing it flipped sign with small changes to the measuring. Then the remaining tint gap into Color Grading: a hue and saturation for the shadows, midtones and highlights wheels, after the mixer's own change to the tint. White balance and tint are left alone: they belong to each photo, and grading works on top of them. Scene colour leaks into the tint (a blue sky, green grass), so a reference with a similar scene and light works best. Every wheel and every mixer colour can be switched off. Lightroom picks a wheel's hue in its own wide colour space (ProPhoto), not in the photo's sRGB, so on screen the hues bend: wheel 110 shows up as 128, 210 as 195 and 223 as 208, and some hues reach further than others. The model runs every wheel hue through that space (`WHEEL_TINT`) and picks the wheel hue that lands on the tint it wants. The highlights wheel rises late: about a third of its tint at mid-grey, half at 0.65, all of it by 0.85. The wheel strength and reach in the model (`GRADE_STRENGTH`, 0.26, and `ZONE_WEIGHT`) and the Yellow range's centre are fitted to Lightroom with one slider at a time on a phone photo, and Saturation and Vibrance are taken to leave the tint alone, because Lightroom's Vibrance spares warm tones. The Color Mixer is fitted too: a lift is weaker than a cut (Red +40 lifted reds by 10 to 20%, Yellow -40 cut yellows by 40%), and the Red range only reaches true reds (HSV 348 to 2, half at 5), not oranges or pinks. Vibrance is measured both ways: going down it is much stronger than going up (-50 halves faint colours and takes strong ones to about x0.63).
3. **Preview** (`lib/preset/adjust.ts`). The before and after runs the same model functions over the canvas. It's an approximation, Lightroom's own engine will differ.
4. **Explain** (`lib/preset/explain.ts`). One plain-English line per slider, e.g. "Shadows +18: lifts the dark areas a little". Each slider can be switched off, which leaves it out of the file.
5. **Preset** (`lib/xmp/templates/v4.ts`). A versioned template for Lightroom Classic 13 or later (Camera Raw 16, process version 2012), using the standard Camera Raw names: the eight Basic sliders, the Color Mixer (`HueAdjustment<Colour>`, `SaturationAdjustment<Colour>`, `LuminanceAdjustment<Colour>` for Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta) and the Color Grading wheels (`SplitToningShadowHue/Saturation`, `ColorGradeMidtoneHue/Sat`, `SplitToningHighlightHue/Saturation`). Blending, Balance and white balance are never written. Never edit a shipped template: add the next version. `v1` to `v3` stay so older history entries can be rebuilt.

No image leaves the browser. The only things sent to Supabase are the measured numbers per photo, the slider and wheel values and the `.xmp` text.

## Landing page

`/` is a public, one-page landing site with a waitlist (`app/(marketing)/`). The app screens sit in `app/(app)/` with their own layout, so URLs are unchanged.

- The waitlist form posts to a server action that inserts into the `waitlist` table with the anon key. RLS allows insert only, so nobody can read the list through the API. See it in the Supabase dashboard (Table Editor, `waitlist`). One row per address, whatever the capitals.
- The before and after and its slider list come from the Generator's own code: `scripts/make-landing-images.ts` flattens a street photo, maps it to a reference with `lib/preset/sliders.ts` and renders the result with `lib/preset/adjust.ts`. The values land in `lib/landing/sample.json`.
- Photos are from Unsplash (free licence) and live in `public/landing/`. Swap in your own by replacing the files with the same names, and rerun the script for the before and after.

## Setup

1. Create a Supabase project. In the SQL editor, run `supabase/migrations/0001_init.sql`, then `0002_waitlist.sql`. It creates `looks`, `generations` and `xmps` with Row Level Security on, a private `presets` storage bucket, a `rls_status()` check, and the insert-only `waitlist` table.
2. Supabase, Authentication, URL Configuration: set Site URL to your app URL and add `http://localhost:3000/**` and `https://<your-domain>/**` to Redirect URLs. Email magic links are on by default.
3. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only, used by `npm run check-setup`)
4. `npm install`, then `npm run dev` and open http://localhost:3000.
5. `npm run check-setup` prints each table and whether RLS is on.

### Local Supabase instead

Needs Docker. `npx supabase start -x studio,realtime,edge-runtime,logflare,vector,imgproxy,postgres-meta,supavisor` runs the migration and prints local keys. Magic-link emails land in the test inbox at http://127.0.0.1:54324.

## Deploy on Vercel

New project from this repo, Root Directory `preset-generator`, framework Next.js. Add the three env vars. `vercel.json` skips builds when nothing in this folder changed.

Live now:

- Site: https://preset-generator-eight.vercel.app (Vercel project `preset-generator`, team glenn-9f53).
- Supabase project `preset-generator` (ref `hncfhabjmrzwcmzfnqmv`, eu-west-1). Migrations 0001 and 0002 applied.
- Supabase Auth Site URL is the live site. Redirect allow list: the live site, `https://*-glenn-9f53.vercel.app/**` for previews, and `http://localhost:3000/**`.
- Other `*-glenn-9f53.vercel.app` addresses sit behind Vercel's login (Deployment Protection). Share the `-eight` address.

## Tests

- `npm test`: unit tests for measuring and mapping, run on the fixture images in `test/fixtures/` (rebuild them with `python3 test/fixtures/make-fixtures.py`). Node 22+.
- `npm run test:e2e`: browser test. Needs local Supabase running and `npm run dev`. Signs in with a magic link from the local inbox, checks the empty state, makes a preset from `test/fixtures/sample/` (two references, three selects), checks every value in the panel matches the `.xmp` (sliders, mixer, wheels), that switching one off leaves it out, the no-camera warning and the note on a much duller select (`dull.jpg`), and records every network request to confirm none carries an image.
- `npm run typecheck`, `npm run check-setup`

## Check it in Lightroom Classic

`test/fixtures/sample/sample-preset.xmp` is the preset the sample shoot produces. To check a file:

1. Lightroom Classic 13 or later, Develop module.
2. Presets panel, the + button, Import Presets. Pick the `.xmp`.
3. It appears under the group "Preset Generator". Click it on any photo.
4. In the Basic panel, compare each slider with the panel in the app. For the sample file: Exposure +1.16, Contrast -26, Highlights -9, Shadows 0, Whites -14, Blacks 0, Vibrance -48, Saturation -25. Temp and Tint shouldn't move.

## Not in this MVP

Billing, plans, a marketplace, a vision model, white balance or tint, batch processing, storing photos. RAW files aren't read: use JPEG, PNG, WebP or AVIF exports.
