"use client";
import { useActionState } from "react";
import { joinWaitlist, type WaitlistState } from "@/app/(marketing)/actions";

export default function WaitlistForm() {
  const [state, action, pending] = useActionState<WaitlistState, FormData>(joinWaitlist, { status: "idle" });

  if (state.status === "ok" || state.status === "already") {
    return (
      <p className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-white" role="status">
        {state.status === "ok" ? "You're on the list. We'll email you when it opens." : "You're already on the list. We'll email you when it opens."}
      </p>
    );
  }

  return (
    <form action={action} className="w-full max-w-md" id="waitlist">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="email" className="sr-only">Email</label>
        <input
          id="email" name="email" type="email" required autoComplete="email" inputMode="email"
          placeholder="you@example.com"
          className="h-12 w-full rounded-xl sm:flex-1 border border-white/15 bg-black/40 px-4 text-base text-white placeholder:text-white/40 backdrop-blur focus:border-amber focus:outline-none"
        />
        {/* Honeypot: hidden from people, filled by bots. */}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
        <button
          disabled={pending}
          className="h-12 rounded-xl bg-amber px-5 font-semibold text-night transition hover:brightness-110 disabled:opacity-60"
        >
          {pending ? "Joining…" : "Join the waitlist"}
        </button>
      </div>
      {state.status === "error" && <p className="mt-2 text-sm text-red-300" role="alert">{state.message}</p>}
    </form>
  );
}
