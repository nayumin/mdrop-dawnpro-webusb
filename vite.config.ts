import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
      ],
      manifest: {
        name: 'DawnPro Web',
        short_name: 'DawnPro',
        description: 'WebUSB hardware controller for the Moondrop Dawn Pro DAC/AMP',
        theme_color: '#111111',
        background_color: '#111111',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2}'],
        globIgnores: [
          'setup.ps1',
          'dawnpro-winusb.exe',
          'SHA256SUMS.txt',
          'LICENSE.libwdi-*.txt',
        ],
        navigateFallbackDenylist: [
          /\/(setup\.ps1|dawnpro-winusb\.exe|SHA256SUMS\.txt|LICENSE\.libwdi-.*\.txt)$/,
        ],
      },
    }),
    {
      name: 'copy-winusb-helper',
      apply: 'build',
      closeBundle() {
        const srcDir = resolve(__dirname, 'tools/dawnpro-winusb');
        const outDir = resolve(__dirname, 'dist');
        const files = [
          'setup.ps1',
          'dawnpro-winusb.exe',
          'SHA256SUMS.txt',
          'LICENSE.libwdi-LGPLv3.txt',
          'LICENSE.libwdi-GPLv3.txt',
        ];
        mkdirSync(outDir, { recursive: true });
        for (const file of files) {
          const src = resolve(srcDir, file);
          if (existsSync(src)) {
            copyFileSync(src, resolve(outDir, file));
          }
        }
      },
    },
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
});
