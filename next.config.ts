import type { NextConfig } from "next";

const configuredProxyLimitMb = Number(process.env.NEXT_PROXY_UPLOAD_LIMIT_MB || 32);
const proxyLimitMb = Number.isFinite(configuredProxyLimitMb) && configuredProxyLimitMb > 0
  ? configuredProxyLimitMb
  : 32;

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.6"],
  experimental: {
    // Multipart có thêm một ít dữ liệu ngoài kích thước tệp. Đặt cao hơn
    // giới hạn 25 MiB của API Drive để Next không cắt mất request.
    proxyClientMaxBodySize: Math.ceil(proxyLimitMb * 1024 * 1024),
  },
};

export default nextConfig;
