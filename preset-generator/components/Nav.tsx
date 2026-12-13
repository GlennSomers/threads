import Link from "next/link";
import { supabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export default async function Nav() {
  let email: string | undefined;
  if (supabaseConfigured) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    email = data.user?.email;
  }
  return (
    <header className="border-b border-line bg-white/90 backdrop-blur">
      <nav className="mx-auto flex max-w-5xl items-center gap-5 px-4 py-3 text-sm">
        <Link href="/generate" className="font-semibold">Preset Generator</Link>
        {email && (
          <>
            <Link href="/generate" className="text-muted hover:text-ink">Generate</Link>
            <Link href="/looks" className="text-muted hover:text-ink">Looks</Link>
            <Link href="/history" className="text-muted hover:text-ink">History</Link>
            <form action="/auth/signout" method="post" className="ml-auto flex items-center gap-3">
              <span className="hidden text-muted sm:inline">{email}</span>
              <button className="text-muted hover:text-ink">Sign out</button>
            </form>
          </>
        )}
      </nav>
    </header>
  );
}
