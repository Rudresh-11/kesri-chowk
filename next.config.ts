import type { NextConfig } from "next";

// Not a static export any more: /order, /kitchen, /admin and the API routes
// need a server. The home page is still prerendered as static HTML.
const nextConfig: NextConfig = {
  images: { unoptimized: true },
  devIndicators: false,
};

export default nextConfig;
