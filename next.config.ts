import type { NextConfig } from "next";
export default {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: [
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "same-origin" },
  ] }],
} satisfies NextConfig;
