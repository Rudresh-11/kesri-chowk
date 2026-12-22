"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      setError(
        error.code === "invalid_credentials"
          ? "That email and password don't match. Check them and try again."
          : error.status === 429
            ? "Too many attempts. Wait a minute, then try again."
            : "Couldn't sign in. Check the connection and try again.",
      );
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate={false}>
      <label className="block">
        <span className="text-sm font-semibold">Email</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className="mt-2 block h-12 w-full rounded-xl border border-lime/20 bg-teak-2 px-4 text-lg outline-none focus:border-kesar focus-visible:ring-2 focus-visible:ring-kesar/50"
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-2 block h-12 w-full rounded-xl border border-lime/20 bg-teak-2 px-4 text-lg outline-none focus:border-kesar focus-visible:ring-2 focus-visible:ring-kesar/50"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-xl border border-laterite/70 bg-laterite/20 px-4 py-3">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="h-14 w-full rounded-full bg-kesar text-lg font-bold text-teak transition-colors hover:bg-kesar-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-kesar disabled:opacity-60"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
