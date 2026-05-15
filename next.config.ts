import type { NextConfig } from 'next'

const securityHeaders = [
  // Prevent this page from being framed by another site (clickjacking)
  { key: 'X-Frame-Options', value: 'DENY' },
  // Stop browsers from guessing MIME types
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Force HTTPS for 1 year; include subdomains
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  // Don't send Referer header when navigating away
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Restrict browser feature access
  {
    key: 'Permissions-Policy',
    value: 'camera=(), geolocation=(), payment=(), usb=()',
  },
  // Minimal CSP — tightened but not so strict it breaks fonts/media
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'", // wasm-unsafe-eval needed for Silero VAD (ONNX runtime)
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:", // https: allows user-set custom wallpaper image URLs
      "media-src 'self' blob:",
      "worker-src 'self' blob:", // AudioWorklet (Silero VAD worklet bundle)
      "connect-src 'self' https://api.elevenlabs.io https://api.anthropic.com https://api.groq.com https://generativelanguage.googleapis.com wss://api.deepgram.com https://storage.googleapis.com",
      "frame-ancestors 'none'",
    ].join('; '),
  },
  // Required for SharedArrayBuffer (Silero VAD / ONNX threading)
  { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
  { key: 'Cross-Origin-Opener-Policy',   value: 'same-origin'  },
]

const nextConfig: NextConfig = {
  // Prevent TF.js packages from being bundled server-side — they're
  // browser-only and all usage is inside ssr:false dynamic components.
  serverExternalPackages: ['@tensorflow/tfjs', '@tensorflow-models/speech-commands', '@ricky0123/vad-web', 'onnxruntime-web', 'pdf-parse'],

  // Turbopack: stub `fs` for browser bundles ONLY so the speech-commands
  // ESM bundle (which has a conditional require('fs')) doesn't fail.
  // { browser: ... } leaves the real fs intact for server bundles.
  turbopack: {
    resolveAlias: {
      fs: { browser: './lib/empty-node-module.js' },
    },
  },

  // Webpack fallback for any non-Turbopack path.
  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.fallback = { ...config.resolve.fallback, fs: false }
    }
    return config
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ]
  },
}

export default nextConfig
