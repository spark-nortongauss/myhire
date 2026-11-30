/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    typedRoutes: true
  },
  async rewrites() {
    // The Vue 3 app (built into public/v2) owns every /v2 route; API and auth routes stay on Next.js.
    return {
      fallback: [
        { source: "/v2", destination: "/v2/index.html" },
        { source: "/v2/:path((?!assets/).*)", destination: "/v2/index.html" }
      ]
    };
  },
  async headers() {
    return [
      { source: "/v2/assets/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/v2/:path((?!assets/).*)", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" }
        ]
      }
    ];
  }
};

export default nextConfig;
