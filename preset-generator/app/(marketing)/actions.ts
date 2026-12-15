"use server";
import { createClient } from "@supabase/supabase-js";

export type WaitlistState = { status: "idle" | "ok" | "already" | "error"; message?: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Adds an email to the waitlist table. Uses the anon key: RLS allows insert only. */
export async function joinWaitlist(_prev: WaitlistState, form: FormData): Promise<WaitlistState> {
  // Bots fill every field. People never see this one.
  if (String(form.get("website") ?? "")) return { status: "ok" };

  const email = String(form.get("email") ?? "").trim();
  if (!EMAIL.test(email) || email.length > 254) return { status: "error", message: "That email doesn't look right." };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { status: "error", message: "The waitlist isn't set up yet. Try again soon." };

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await supabase.from("waitlist").insert({ email });
  if (!error) return { status: "ok" };
  if (error.code === "23505") return { status: "already" };
  console.error("waitlist insert failed", error.code, error.message);
  return { status: "error", message: "Something went wrong. Try again in a minute." };
}
