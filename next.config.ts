import type { NextConfig } from "next";

const rawDeploymentId = process.env.NEXT_DEPLOYMENT_ID
  || process.env.VERCEL_GIT_COMMIT_SHA
  || process.env.GITHUB_SHA
  || process.env.SOURCE_COMMIT
  // Fallback dùng cho máy chủ tự triển khai; tăng giá trị khi phát hành bản mới.
  || "doankhoaktck-media-api-v2";
const deploymentId = rawDeploymentId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "doankhoaktck-media-v2";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.6"],
  ...(deploymentId ? { deploymentId } : {}),
};

export default nextConfig;
