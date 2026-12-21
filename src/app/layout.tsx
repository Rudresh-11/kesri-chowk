import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kesari Chowk Pure Veg — केसरी चौक",
  description: "A pure-vegetarian Maharashtrian restaurant built around an open-sky courtyard. Explore it in 3D, order online, or book a table.",
  openGraph: { images: ["media/courtyard-dusk-sm.jpg"] },
};

export const viewport: Viewport = { themeColor: "#1d130e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
