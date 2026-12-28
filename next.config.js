/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // `npm run vps` menghasilkan folder out/ berisi file statis, cukup dilayani Nginx tanpa Node.
  ...(process.env.npm_lifecycle_event === 'vps' && { output: 'export' }),
}

module.exports = nextConfig
