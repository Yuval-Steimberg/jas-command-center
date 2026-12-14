/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Every page reads live sources; the client router must never replay a stale snapshot.
  experimental: {
    staleTimes: { dynamic: 0 },
    // The two chats send screenshots through server actions (up to 4 resized JPEGs). Next's default is 1 MB;
    // Vercel's own request cap is 4.5 MB.
    serverActions: { bodySizeLimit: '4mb' },
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }]
  },
}

export default nextConfig
