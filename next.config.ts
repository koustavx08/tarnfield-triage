import type { NextConfig } from "next";

// Every page shows live, per-person work, so nothing is cached or prerendered.
const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "@electric-sql/pglite", "unpdf", "@napi-rs/canvas"],
  outputFileTracingIncludes: { "/**": ["./samples/**/*", "./lib/schema.sql"] },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
