import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fully authenticated, per-user app: every screen is dynamic, so we keep the
  // classic request-time rendering model instead of Cache Components.
  cacheComponents: false,
  // PGlite resolves its wasm/data files via import.meta.url; bundling breaks that.
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "commons.wikimedia.org" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "a.espncdn.com" },
    ],
  },
};

export default nextConfig;
