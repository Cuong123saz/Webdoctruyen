import type { NextConfig } from 'next';

const apiInternal = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // Trình duyệt chỉ gọi /api/* cùng domain; Next chuyển tiếp sang Fastify.
  // Nhờ vậy cookie (aid, sid) là first-party và không cần CORS.
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiInternal}/:path*` },
      // Swagger UI của Fastify sinh đường dẫn tuyệt đối /docs/static/..., nên chuyển tiếp nguyên /docs.
      { source: '/docs', destination: `${apiInternal}/docs` },
      { source: '/docs/:path*', destination: `${apiInternal}/docs/:path*` },
    ];
  },
  transpilePackages: ['@doc-truyen/shared'],
  poweredByHeader: false,
};

export default nextConfig;
