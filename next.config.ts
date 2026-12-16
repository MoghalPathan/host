import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `node .next/standalone/server.js` is what the production container runs.
  output: "standalone",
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
