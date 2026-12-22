import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";

/** The site's public address: NEXT_PUBLIC_SITE_URL if set, else the host this request came in on. */
export async function siteOrigin() {
  const fixed = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export const orderUrl = (origin: string, token: string) => `${origin}/order?t=${encodeURIComponent(token)}`;

/** Inline SVG markup for a QR code (generated from our own URL, safe to inline). */
export function qrSvg(text: string) {
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: "#1d130e", light: "#ffffff" },
  });
}
