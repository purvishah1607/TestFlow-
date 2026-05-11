/** @type {import('next').NextConfig} */
const nextConfig = {
  /** Browsers still request `/favicon.ico` by default; avoid noisy 404 when only SVG exists. */
  async redirects() {
    return [{ source: "/favicon.ico", destination: "/favicon.svg", permanent: false }];
  },
  experimental: {
    /** Queue bootstrap runs from root layout + `/api/health` (see `initQueue`). Importing the runner from
     *  `instrumentation.ts` pulls Puppeteer/pngjs into the instrumentation webpack layer and breaks builds/runtime. */
    instrumentationHook: false,
    serverComponentsExternalPackages: [
      "lighthouse",
      "chrome-launcher",
      "playwright",
      "puppeteer",
      "pdfkit",
      "sharp",
    ],
  },
  webpack: (config, { isServer }) => {
    if (isServer && Array.isArray(config.externals)) {
      config.externals.push("lighthouse", "chrome-launcher");
    }
    return config;
  },
};

export default nextConfig;
