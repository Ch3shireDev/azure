/// <reference types="vitest/config" />
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the project under /<repo-name>/. Override with BASE_PATH.
const base = process.env.BASE_PATH ?? '/azure/'

// `--mode koko` builds the copy embedded in koko.edu.pl: Koko's look, and no service worker or manifest of its own.
export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    mode === 'koko' && {
      name: 'koko-entry',
      transformIndexHtml: {
        order: 'pre' as const,
        handler: (html: string) => html.replace('/src/main.tsx', '/src/main.koko.tsx'),
      },
    },
    mode !== 'koko' && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'logo.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'AI-200 Quiz',
        short_name: 'AI-200',
        description: 'Exam-style practice questions for Microsoft Azure AI-200',
        lang: 'en',
        theme_color: '#0078d4',
        background_color: '#212529',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  build: {
    // highlight.js + bootstrap + react-markdown; fine for an offline-first PWA
    chunkSizeWarningLimit: 1000,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
}))
