# Lightroom Preset Generator

Pick a reference look and a few photos from a shoot. Get a Lightroom preset (`.xmp`) whose sliders are worked out from how the images differ, with a plain-English line for each slider.

Photos are read in the browser and never uploaded. Only the numbers measured from them (histograms, colour averages, edge and centre brightness) are saved.

## How it works

1. **Measure** (`lib/analysis/measure.ts`). Each photo is drawn to a canvas at 512px and measured: a brightness histogram, a saturation histogram, average colour per Lightroom HSL band, shadow/midtone/highlight colour, edge vs centre brightness, and local contrast. Camera data comes from `exifr`.
2. **Fit** (`lib/analysis/derive.ts`). A small search finds the tone sliders (Exposure, Contrast, Highlights, Shadows, Whites, Blacks) that move the shoot's brightness percentiles onto the reference's. Saturation and Vibrance are fitted the same way. HSL, Clarity, shadow and highlight colour grading, and vignette come from the gaps left after that.
3. **Preview** (`lib/analysis/render.ts`). The before and after uses the same model as the fit (`lib/analysis/model.ts`), so it shows what the numbers do. It approximates Lightroom. It is not Adobe's rendering.
4. **Preset** (`lib/xmp/`). The file comes from a versioned template (`templates/v1.ts`). Never edit a shipped template: add `v2`. Old generations rebuild with the template recorded in `xmps.lightroom_version`.

White balance and tint are never touched. Shadow and highlight colour is measured against the midtones, so a whole-image colour cast doesn't leak in.

## Setup

1. Create a Supabase project. In the SQL editor, run `supabase/migrations/0001_init.sql`. It creates `looks`, `generations` and `xmps` with Row Level Security on, a private `presets` storage bucket, and a `rls_status()` check.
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

## Scripts

- `npm run dev`, `npm run build`, `npm start`
- `npm test`: unit tests for the fit, renderer and template (Node 22+)
- `npm run typecheck`
- `npm run check-setup`

## Not in this MVP

Billing, plans, a marketplace, a vision model, white balance or tint, batch processing, storing photos. RAW files aren't read: use JPEG, PNG, WebP or AVIF exports.
