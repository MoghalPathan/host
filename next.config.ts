import type { NextConfig } from "next";

// The production image sets NEXT_OUTPUT=standalone and runs `node server.js` from
// `.next/standalone`. Regular builds (`npm run build && npm run start`, CI, Vercel) keep
// the standard server, which `next start` requires.
const standalone = process.env.NEXT_OUTPUT === "standalone";

const nextConfig: NextConfig = {
  ...(standalone ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  serverExternalPackages: ["@libsql/client", "libsql"],
  // The proxy buffers bodies so both the edge guards and route handlers can read them.
  // API bodies are capped at 64 KB; 128 KB leaves room for framing while bounding memory use.
  experimental: {
    proxyClientMaxBodySize: "128kb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
