import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build`         → dist/ = o PWA (service worker, manifest, ícones). Publique essa pasta em HTTPS.
// `npm run build:single`  → dist-single/index.html com tudo embutido (só para prévia; sem service worker)
// identificação do build (aparece em Conta → Sobre) para conferir se a atualização chegou no aparelho
const BUILD = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    mode === 'single'
      ? viteSingleFile()
      : VitePWA({
          registerType: 'prompt',          // nova versão: o app avisa e a pessoa escolhe quando atualizar (não interrompe treino)
          injectRegister: false,           // registro feito em src/lib/pwa.js
          includeAssets: ['icon.svg', 'apple-touch-icon.png'],
          manifest: {
            id: './',
            name: 'Treinaê',
            short_name: 'Treinaê',
            description: 'Seu personal com IA: treino em casa ou na academia, para a família toda.',
            lang: 'pt-BR',
            dir: 'ltr',
            start_url: './',
            scope: './',
            display: 'standalone',
            display_override: ['standalone'],
            orientation: 'portrait',
            background_color: '#000000',
            theme_color: '#000000',
            categories: ['health', 'fitness', 'lifestyle'],
            icons: [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
              { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
            shortcuts: [
              { name: 'Treino de hoje', short_name: 'Treinar', url: './#hoje', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
              { name: 'Registrar refeição', short_name: 'Refeição', url: './#alimentacao', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
            ],
          },
          workbox: {
            // tudo do app fica em cache: o treino funciona sem internet
            globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2,webmanifest}'],
            navigateFallback: 'index.html',
            navigateFallbackDenylist: [/\/(privacidade|termos)\.html$/],   // páginas públicas abrem como página, não como app
            cleanupOutdatedCaches: true,
            // imagens do catálogo ampliado (fotos e ilustrações remotas): ficam em cache depois da 1ª vez
            runtimeCaching: [{
              urlPattern: ({ url }) => url.hostname === 'raw.githubusercontent.com' || url.hostname === 'cdn.jsdelivr.net',
              handler: 'CacheFirst',
              options: { cacheName: 'exercicios-img', expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 90 }, cacheableResponse: { statuses: [0, 200] } },
            }],
            // push e clique na notificação
            importScripts: ['push-sw.js'],
          },
          devOptions: { enabled: false },
        }),
  ],
  resolve: mode === 'single' ? { alias: { 'virtual:pwa-register': '/src/lib/pwa-stub.js' } } : undefined,
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 100_000_000 }
    : {
      outDir: 'dist',
      // catálogo de exercícios (~1.600 itens) em arquivo próprio: muda pouco e fica em cache separado do app
      rollupOptions: { output: { manualChunks: (id) => (id.includes('catalog-extra.json') ? 'catalogo' : undefined) } },
    },
}));
