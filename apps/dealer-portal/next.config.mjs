/** @type {import("next").NextConfig} */
const nextConfig = {
  transpilePackages: ["@salvage/types", "@salvage/ui", "@salvage/wix-client", "@salvage/db"],
  serverExternalPackages: ["pg"],
};

export default nextConfig;
