import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/staff/server";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staff sign in — Kesari Chowk",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const target = safeNextPath(next);

  // Already signed in: go straight to the staff area (it handles non-staff accounts).
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) redirect(target);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-16">
      <p className="display text-2xl text-kesar">Kesari Chowk</p>
      <h1 className="display mt-8 text-4xl">Staff sign in</h1>
      <p className="mt-3 leading-relaxed text-lime-dim">For the kitchen board and the admin pages. Guests order from the QR code on their table.</p>
      <LoginForm next={target} />
      <p className="mt-8 text-sm leading-relaxed text-lime-dim">
        Forgot your password or need an account? Ask the restaurant&apos;s admin.
      </p>
    </main>
  );
}
