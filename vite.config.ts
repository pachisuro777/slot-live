import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/slot-live/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Slot Live',
        short_name: 'Slot Live',
        description: '仲間内リアルタイム実戦ボード',
        theme_color: '#111827',
        background_color: '#111827',
        display: 'standalone',
        scope: '/slot-live/',
        start_url: '/slot-live/',
      },
    }),
  ],
})