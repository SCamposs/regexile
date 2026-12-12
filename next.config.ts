import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql"],
  outputFileTracingExcludes: { "/api/workspace": ["./.local/**/*"] },
};

export default nextConfig;
