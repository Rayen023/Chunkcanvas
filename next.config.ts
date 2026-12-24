import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The default corner covers the Settings button.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
