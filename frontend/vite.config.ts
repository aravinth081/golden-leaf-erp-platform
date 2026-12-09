import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import fs from 'fs';
import { pathToFileURL } from 'url';

export default defineConfig({
  plugins: [
    {
      name: 'serve-public-static',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!req.url) return next();
          const cleanUrl = req.url.split('?')[0];
          if (cleanUrl.startsWith('/assets/') && cleanUrl.endsWith('.js')) {
            const requestedFile = path.resolve(import.meta.dirname, 'dist', cleanUrl.replace(/^\//, ''));
            if (!fs.existsSync(requestedFile)) {
              // Dynamically resolve stale hash chunk requests across deploys/rebuilds
              const basename = path.basename(cleanUrl);
              const chunkPrefix = basename.replace(/-[A-Za-z0-9_-]+\.js$/, '');
              const assetsDir = path.resolve(import.meta.dirname, 'dist', 'assets');
              if (fs.existsSync(assetsDir)) {
                try {
                  const files = fs.readdirSync(assetsDir);
                  const match = files.find(f => f.startsWith(chunkPrefix + '-') && f.endsWith('.js'));
                  if (match) {
                    const content = fs.readFileSync(path.join(assetsDir, match));
                    res.setHeader('Content-Type', 'text/javascript');
                    res.setHeader('Content-Length', content.length);
                    res.end(content);
                    return;
                  }
                } catch {}
              }
            }
          }
          next();
        });
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url) return next();
          const cleanUrl = req.url.split('?')[0];
          if (cleanUrl === '/api/gold-rate') {
            try {
              const handlerUrl = pathToFileURL(path.resolve(import.meta.dirname, 'api', 'gold-rate.js')).href;
              const mod = await import(handlerUrl);
              await mod.default(req, res);
              return;
            } catch (err: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ ok: false, error: err?.message || 'Gold rate proxy error' }));
              return;
            }
          }
          const relativePath = cleanUrl.replace(/^\//, '');
          if (!relativePath) return next();
          const publicPath = path.resolve(import.meta.dirname, 'public', relativePath);
          if (fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
            const ext = path.extname(publicPath).toLowerCase();
            const mimeTypes: Record<string, string> = {
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.svg': 'image/svg+xml',
              '.ico': 'image/x-icon',
              '.webp': 'image/webp',
              '.json': 'application/json',
            };
            const fileBuf = fs.readFileSync(publicPath);
            res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
            res.setHeader('Content-Length', fileBuf.length);
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.end(fileBuf);
            return;
          }
          next();
        });
      },
    },
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      devOptions: {
        enabled: false,
      },
      manifest: {
        name: 'Golden Leaf Finance',
        short_name: 'GLF',
        description: 'Finance Collection & Loan Management System',
        theme_color: '#D4AF37',
        background_color: '#1A1A1A',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{ico,png,svg,woff2,webp}', 'manifest.webmanifest'],
        globIgnores: ['**/pdfGenerator*', '**/jspdf*', '**/html2canvas*'],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'html-pages-cache',
              networkTimeoutSeconds: 10,
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24,
              },
            },
          },
          {
            urlPattern: /\/assets\/.*\.(?:js|css)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'app-assets-cache',
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 150,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    modulePreload: {
      resolveDependencies: (_filename, deps) => {
        return deps.filter((dep) => !dep.includes('charts'));
      },
    },
    rollupOptions: {
      output: {
        // The preload helper gets its own chunk; otherwise it lands in vendor-pdf and every page downloads it.
        codeSplitting: {
          groups: [
            { name: 'vendor-runtime', test: /preload-helper|rolldown[\/]runtime/, priority: 100 },
            { name: 'vendor-react', test: /[\/]node_modules[\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run|react-is)[\/]/, priority: 90 },
            { name: 'vendor-charts', test: /[\/]node_modules[\/](recharts|d3-[^\/]+|victory-vendor)[\/]/, priority: 88 },
            { name: 'vendor-animation', test: /[\/]node_modules[\/](framer-motion|motion-dom|motion-utils)[\/]/, priority: 87 },
            { name: 'vendor-icons', test: /[\/]node_modules[\/](lucide-react)[\/]/, priority: 86 },
            { name: 'vendor-backend', test: /[\/]node_modules[\/](@supabase|firebase|@firebase)[\/]/, priority: 85 },
            // PDF libraries are left out on purpose so they split along the dynamic import.
            { name: 'vendor-libs', test: /[\/]node_modules[\/](?!(jspdf|jspdf-autotable|html2canvas|canvg|dompurify|fflate|fast-png)[\/])/, priority: 1 },
          ],
        },
      },
    },
  },
  server: {
    port: 3000,
    host: true,
  },
  optimizeDeps: {
    entries: ['src/main.tsx'],
  },
});
