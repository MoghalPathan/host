import type { NextConfig } from "next";

// The production image sets NEXT_OUTPUT=standalone and runs `node server.js` from
// `.next/standalone`. Regular builds (`npm run build && npm run start`, CI, Vercel) keep
// the standard server, which `next start` requires.
const standalone = process.env.NEXT_OUTPUT === "standalone";

const nextConfig: NextConfig = {
  ...(standalone ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  serverExternalPackages: ["@libsql/client", "libsql"],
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
