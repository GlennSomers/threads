import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service role client. It skips Row Level Security, so it must never reach the browser.
// Nothing in the app's request path uses it yet. It is here for admin jobs.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
