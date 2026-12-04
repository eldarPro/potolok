/// <reference types="vitest" />

import legacy from '@vitejs/plugin-legacy'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vitejs.dev/config/
// `--mode android` is the Capacitor build: served from the WebView root and talks to the server (.env.android).
export default defineConfig(({ mode }) => ({
  base: mode === 'android' || process.env.NODE_ENV !== 'production' ? '/' : '/potolok/',
  server: {
    // Lets the dev server answer through a localtunnel/ngrok hostname for
    // phone testing — dev-only, not shipped in a build.
    allowedHosts: true,
  },
  plugins: [
    react(),
    legacy()
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  }
}))
