import type { NextConfig } from "next";

// STATIC_EXPORT=1 builds the HW2 prototype as static files for GitHub Pages
// (served under BASE_PATH). Without it, this is a normal Next.js app ready
// for Vercel in HW3 (API routes, database, sign-in).
const isExport = process.env.STATIC_EXPORT === "1";
const basePath = isExport ? process.env.BASE_PATH ?? "" : "";

const nextConfig: NextConfig = isExport
  ? {
      output: "export",
      basePath,
      trailingSlash: true,
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_BASE_PATH: basePath },
      // Cache Components and Partial Prefetching are not supported with static export.
      cacheComponents: false,
      partialPrefetching: false,
    }
  : {
      env: { NEXT_PUBLIC_BASE_PATH: "" },
      cacheComponents: true,
      partialPrefetching: true,
    };

export default nextConfig;
