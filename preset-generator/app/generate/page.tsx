import { createClient } from "@/lib/supabase/server";
import type { LookRow } from "@/lib/db";
import GenerateClient from "./GenerateClient";

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ look?: string }> }) {
  const { look } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("looks")
    .select("id, name, reference_stats, created_at")
    .order("created_at", { ascending: false });
  return <GenerateClient looks={(data ?? []) as LookRow[]} initialLookId={look} />;
}
