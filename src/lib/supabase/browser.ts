"use client";
import { createBrowserClient } from "@supabase/ssr";
import { supabasePublicEnv } from "./env";

/** Staff client in the browser (session in cookies). RLS applies. */
export function supabaseBrowser() {
  const { url, key } = supabasePublicEnv();
  return createBrowserClient(url, key);
}
