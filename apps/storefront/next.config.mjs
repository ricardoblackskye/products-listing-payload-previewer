/** @type {import("next").NextConfig} */
const nextConfig = {
  transpilePackages: ["@salvage/types", "@salvage/ui"],
  serverExternalPackages: ["pg", "@salvage/db"],
  webpack(config) {
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias ?? {}),
      ".js": [".ts", ".tsx", ".js", ".jsx"],
    };
    return config;
  },
};

export default nextConfig;
