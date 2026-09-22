/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: '/logo.png',
        destination: '/logo.PNG',
      },
    ]
  },
}

export default nextConfig
