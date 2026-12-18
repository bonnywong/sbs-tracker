import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',                               // works under any GitHub Pages repo name
  plugins: [VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icon-192.png', 'icon-512.png', 'icon-maskable.png'],
    workbox: {
      globPatterns: ['**/*.{js,css,html,png,jpg}'],   // includes every demo photo, so the app is fully offline
      maximumFileSizeToCacheInBytes: 4_000_000,
      importScripts: ['sw-timer.js'],
    },
    manifest: {
      name: 'SBS Tracker', short_name: 'SBS', description: 'SBS Hypertrophy training log with gym and home (Innodigym) variants',
      start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#121211', theme_color: '#121211',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
  })],
});
