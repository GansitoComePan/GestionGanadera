import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'GestionGanadera - Gestión ganadera',
        short_name: 'GestionGanadera',
        description: 'PWA ganadera offline-first para trabajo en campo',
        theme_color: '#daccc0',
        background_color: '#f8f6f4',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        // Íconos que SÍ existen en /public (generados por
        // @vite-pwa/assets-generator). 'any maskable' en un mismo ícono está
        // desaconsejado: el maskable va aparte, con su margen de seguridad.
        // Este es el ÚNICO manifest de la app (index.html ya no enlaza el
        // public/manifest.json viejo, que apuntaba a logo192/512 inexistentes).
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}']
      }
    })
  ]
});
