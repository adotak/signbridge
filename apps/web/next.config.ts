import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
/**
 * Everything the page may connect to. MediaPipe tries to send usage metrics to Google; SignBridge
 * promises that nothing about a signer leaves the device, so only the listed places are allowed.
 */
const connectSrc = [
  "'self'",
  apiUrl,
  apiUrl.replace(/^http/, "ws"),
  "https://storage.googleapis.com", // hand and body tracking models, first use only
  ...(process.env.NODE_ENV === "development" ? ["ws:"] : []), // hot reload
].join(" ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: `connect-src ${connectSrc}` },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Camera/mic are only requested behind the consent gate (Phase 1+).
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
  transpilePackages: [
    "@signbridge/ui",
    "@signbridge/avatar",
    "@signbridge/recognition",
    "@signbridge/sign-core",
  ],
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default withNextIntl(config);
