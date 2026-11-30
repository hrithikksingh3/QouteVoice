import type { NextConfig } from "next";

// Static export: deployed as a Render Static Site (free, always on, no cold starts).
// Security headers are applied by the host (see render.yaml), not by Next.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  distDir: process.env.NEXT_OUTPUT_DIR || (process.env.NODE_ENV === "development" ? ".next-dev" : ".next"),
};
export default nextConfig;
