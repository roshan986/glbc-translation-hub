import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  server: {
    host: true,
    port: 5173
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'pwa-192.svg', 'pwa-512.svg', 'kjv/*.json'],
      manifest: {
        name: 'GLBC Bible Translation Hub',
        short_name: 'GLBC Hub',
        description: 'Modern Scripture Review Hub for Kannada Bible Translation',
        theme_color: '#1e293b',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait-primary',
        icons: [
          {
            src: '/pwa-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          },
          {
            src: '/pwa-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        // =========================================================================
        // LAYMAN EXPLANATION FOR WORKBOX AUTO-UPDATE:
        // Normally, a PWA (app on phone) waits until all browser tabs are closed
        // before installing an update. These 3 settings tell the phone / browser:
        // 1. skipWaiting: Immediately activate the new version without waiting.
        // 2. clientsClaim: Take control of all open pages immediately.
        // 3. cleanupOutdatedCaches: Delete old, stale cached files so users never
        //    run old code or get stuck on yesterday's screens.
        // =========================================================================
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
        globIgnores: ['**/kjv-strongs/!(ROM).json'],
        runtimeCaching: [
          {
            urlPattern: /\/kjv-strongs\/.*\.json$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'kjv-strongs-cache',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ]
})
