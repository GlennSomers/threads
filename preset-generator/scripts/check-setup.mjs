// Confirms the three tables exist with Row Level Security on.
// Run: npm run check-setup (reads .env.local). Uses the service role key, server side only.
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await supabase.rpc("rls_status");
if (error) {
  console.error("Could not read table status. Has supabase/migrations/0001_init.sql been run?");
  console.error(error.message);
  process.exit(1);
}

const want = ["generations", "looks", "xmps"];
let ok = true;
for (const name of want) {
  const row = data.find((r) => r.table_name === name);
  const line = !row ? "missing" : row.rls_enabled ? "exists, RLS on" : "exists, RLS OFF";
  if (!row || !row.rls_enabled) ok = false;
  console.log(`${name.padEnd(12)} ${line}`);
}
process.exit(ok ? 0 : 1);
