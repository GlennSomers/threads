import { supabaseConfigured } from "@/lib/supabase/env";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div className="mx-auto max-w-sm pt-16">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="mt-2 text-sm text-muted">
        We email you a link. No password. Your photos never leave your browser, only the numbers we measure from them.
      </p>
      {supabaseConfigured ? (
        <LoginForm next={next?.startsWith("/") ? next : "/generate"} />
      ) : (
        <div className="mt-6 rounded-xl border border-line bg-white p-4 text-sm">
          Supabase isn&apos;t set up yet. Copy <code>.env.example</code> to <code>.env.local</code>, fill in{" "}
          <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then restart{" "}
          <code>npm run dev</code>.
        </div>
      )}
      {error && <p className="mt-4 text-sm text-red-600">That link didn&apos;t work. It may have expired. Ask for a new one.</p>}
    </div>
  );
}
