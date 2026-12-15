"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function DeleteButton({ table, id, confirmText }: { table: "looks" | "generations"; id: string; confirmText: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        if (!window.confirm(confirmText)) return;
        setBusy(true);
        const supabase = createClient();
        if (table === "generations") {
          // Remove the stored preset files too. RLS limits this to the user's own folder.
          const { data } = await supabase.from("xmps").select("file_path").eq("generation_id", id);
          if (data?.length) await supabase.storage.from("presets").remove(data.map((x) => x.file_path));
        }
        const { error } = await supabase.from(table).delete().eq("id", id);
        setBusy(false);
        if (error) window.alert(error.message);
        else router.refresh();
      }}
      className="text-sm text-muted hover:text-red-600 disabled:opacity-40"
    >
      Delete
    </button>
  );
}
