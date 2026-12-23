import "server-only";
import { NextResponse } from "next/server";

export const noStore = { "Cache-Control": "no-store" };

/** Reads a small JSON body; null if it's too large or not JSON. */
export async function readJson(req: Request, maxBytes = 4096): Promise<unknown | null> {
  const raw = await req.text();
  if (raw.length > maxBytes) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const jsonError = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status, headers: noStore });

/** The stable message a database function raised (e.g. "slot_full"), if it's one we know. */
export function raisedCode<T extends string>(err: { message?: string; code?: string }, codes: readonly T[]): T | null {
  if (err.code !== "P0001") return null;
  return codes.find((c) => err.message === c) ?? null;
}
