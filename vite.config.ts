import { defineConfig, loadEnv, type Plugin } from 'vite';
import { resolve, dirname } from 'path';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { brotliCompressSync, constants } from 'zlib';
import { VitePWA } from 'vite-plugin-pwa';

import { rssProxyPlugin } from './src/plugins/rss-proxy';
import { rssJsonProxyPlugin } from './src/plugins/rss-json-proxy';
import { biogasProxyPlugin } from './src/plugins/biogas-proxy';
import { dromEnergyProxyPlugin } from './src/plugins/drom-energy-proxy';
import { eolienProxyPlugin } from './src/plugins/eolien-proxy';
import { financeProxyPlugin } from './src/plugins/finance-proxy';
import { commoditiesProxyPlugin } from './src/plugins/commodities-proxy';
import { trafficTileProxyPlugin } from './src/plugins/traffic-tile-proxy';
import { oilProxyPlugin } from './src/plugins/oil-proxy';
import { fuelPricesProxyPlugin } from './src/plugins/fuel-prices-proxy';
import { elusProxyPlugin } from './src/plugins/elus-proxy';
import { synthesisProxyPlugin } from './src/plugins/synthesis-proxy';
import { ministersProxyPlugin } from './src/plugins/ministers-proxy';
import { sentinelNdwiProxyPlugin } from './src/plugins/sentinel-ndwi-proxy';
import { nuclearProxyPlugin } from './src/plugins/nuclear-proxy';
import { gasPirProxyPlugin } from './src/plugins/gas-pir-proxy';
import { situationHistoryProxyPlugin } from './src/plugins/situation-history-proxy';
import { newsProxyPlugin } from './src/plugins/news-proxy';
import { mtgFrpProxyPlugin } from './src/plugins/mtg-frp-proxy';
import { apiRouterFallbackPlugin } from './src/plugins/api-router-fallback';
import { startRelayServer } from './ais-relay.js';

// Brotli precompression — creates .br companion files for all JS/CSS/HTML assets.
// Vercel edge serves .br automatically when the client sends Accept-Encoding: br.
// Quality 11 = maximum compression (~60-70% smaller than gzip on JS).
const brotliPrecompressPlugin = (): Plugin => ({
  name: 'brotli-precompress',
  apply: 'build',
  generateBundle(_, bundle) {
    const compressible = /\.(js|css|html|svg|json|wasm|xml|txt)$/;
    for (const [fileName, chunk] of Object.entries(bundle)) {
      if (!compressible.test(fileName)) continue;
      const raw =
        chunk.type === 'chunk'
          ? chunk.code
          : chunk.source instanceof Uint8Array
            ? chunk.source
            : String(chunk.source);
      try {
        const compressed = brotliCompressSync(raw, {
          params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
        });
        this.emitFile({ type: 'asset', fileName: `${fileName}.br`, source: compressed });
      } catch {
        // skip files that fail to compress
      }
    }
  },
});

const appVersionPlugin = (): Plugin => {
  const buildId =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.FRANCE_MONITOR_BUILD_ID ||
    String(Date.now());
  const payload = `${JSON.stringify({ version: pkg.version, buildId })}\n`;

  return {
    name: 'app-version',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(payload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
};

/**
 * Pages statiques du pied de page (/about, /methodology, /legal, /contact, /docs) : en production Caddy réécrit {path} en
 * {path}.html (deploy/oracle/Caddyfile, @staticPages) ; le serveur de dev renvoyait l'application, d'où des liens « morts » en local
 * (03/11/2026). Même réécriture ici.
 */
const STATIC_PAGES = new Set(['/about', '/methodology', '/legal', '/contact', '/docs']);
const staticPagesPlugin = (): Plugin => ({
  name: 'static-pages',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [path, query] = (req.url ?? '').split('?');
      if (STATIC_PAGES.has(path)) req.url = `${path}.html${query ? `?${query}` : ''}`;
      next();
    });
  },
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const pkg = JSON.parse(readFileSync(resolve(__dirname, './package.json'), 'utf-8'));
let aisRelayStarted = false;

const aisRelayPlugin = (apiKey: string) => ({
  name: 'ais-relay-plugin',
  configureServer() {
    if (aisRelayStarted) return;
    aisRelayStarted = true;
    startRelayServer({ aisApiKey: apiKey, mode: 'development' });
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const aisApiKey = env.VITE_AISSTREAM_KEY || '';

  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      // Identifiant du build : version des scripts autonomes de public/ (cartes Sécurité et Santé), changée à chaque déploiement.
      __BUILD_ID__: JSON.stringify(Date.now().toString(36)),
    },
    plugins: [
      staticPagesPlugin(),
      rssProxyPlugin(),
      rssJsonProxyPlugin(),
      biogasProxyPlugin(),
      dromEnergyProxyPlugin(),
      gasPirProxyPlugin(),
      eolienProxyPlugin(),
      financeProxyPlugin(),
      commoditiesProxyPlugin(),
      trafficTileProxyPlugin(),
      oilProxyPlugin(),
      fuelPricesProxyPlugin(),
      elusProxyPlugin(),
      synthesisProxyPlugin(),
      ministersProxyPlugin(),
      sentinelNdwiProxyPlugin(),
      nuclearProxyPlugin({
        clientId: env.RTE_CLIENT_ID ?? '',
        clientSecret: env.RTE_CLIENT_SECRET ?? '',
      }),
      situationHistoryProxyPlugin(),
      newsProxyPlugin({
        databaseUrl: env.DATABASE_URL ?? '',
      }),
      mtgFrpProxyPlugin(),
      // Doit rester APRÈS tous les plugins proxy : sert en dev toute route /api/* sans plugin dédié
      // via le routeur de production (api/_utils/dispatch.js).
      apiRouterFallbackPlugin(),
      aisRelayPlugin(aisApiKey),
      appVersionPlugin(),
      brotliPrecompressPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        // Uniquement les icônes : `includeAssets` contourne globIgnores et le plafond de taille,
        // et 'data/*.geojson' ajoutait eolien-france (4,6 Mo) et departements (3,3 Mo) au précache.
        // Les données /data/ restent servies à la demande par la règle runtime StaleWhileRevalidate.
        includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'France Monitor',
          short_name: 'FranceMonitor',
          description: "Dashboard d'intelligence et d'actualités françaises en temps réel",
          theme_color: '#0a0a0f',
          background_color: '#0a0a0f',
          display: 'standalone',
          icons: [
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
            },
            {
              src: 'icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,json,geojson}'],
          // Exclure les workers AI (~800 KB chacun) et les chunks lourds du precache.
          // Ils sont chargés à la demande et mis en cache via runtimeCaching.
          globIgnores: [
            '**/ai-worker-*.js',
            '**/summarization-worker-*.js',
            '**/maplibre-*.js',
            '**/onnxruntime-*.js',
            '**/transformers-*.js',
            'version.json',
            // Images de la landing : jamais nécessaires au démarrage du
            // tableau de bord, mises en cache à la demande via le
            // runtimeCaching CacheFirst /landing/ ci-dessous.
            'landing/*.png',
            'landing/*.webp',
            'landing/*.avif',
            // GeoJSON/JSON lourds (> 500 KB) : chargés à la demande, pas au
            // démarrage. Restent disponibles hors-ligne après un premier accès
            // via le runtimeCaching StaleWhileRevalidate /data/ ci-dessous.
            'data/eolien-france.geojson',
            'data/departements.geojson',
            'data/maires-politique.json',
            'data/history-dev.json', // données de démonstration du plugin de dev uniquement
            'data/drom-energy/raw/*.geojson',
            'data/drone-restrictions.json', // zones drones DGAC (1,5 Mo), lues à l'ouverture de la couche
            // Carte Santé : lus à l'ouverture de l'onglet ; eau et décès réécrits chaque semaine par le minuteur fm-eau-potable.
            'data/ehpad.json',
            'data/eau-potable.json',
            'data/deces.json',
            'data/webcams.json', // recensement des webcams, lu à l'ouverture de la couche
            'data/seveso.json', // sites Seveso (Géorisques), lus à l'allumage de la pastille En bref
            'data/communes.json', // communes et populations (INSEE), lues pour la population exposée de l'Environnement
            'data/carreaux/**', // habitants par carreau de 200 m (Insee, 46 Mo), un département lu par tronçon en crue
            'data/flux-pietons/**', // prévisions flux_osint, relues toutes les 15 min (jamais servies du cache)
          ],
          // Abaissé de 3 Mo à 1 Mo : les gros GeoJSON/JSON ci-dessus sont
          // exclus explicitement du precache : ce plafond n'a plus besoin de
          // couvrir des fichiers multi-Mo au démarrage. Relevé à 1,25 Mo le 26/10/2026 : le fichier principal de
          // l'application (App-*.js, 1 048 676 octets) touchait le plafond de 1 Mo et doit rester précaché ; les données
          // restent exclues par la liste ci-dessus.
          maximumFileSizeToCacheInBytes: 1.25 * 1024 * 1024,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/api/'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'api-runtime',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 10 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/basemaps\.cartocdn\.com\/.*$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'carto-basemap',
                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/landing/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'landing-images',
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(?:gstatic|googleapis)\.com\/.*$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts',
                expiration: {
                  maxEntries: 24,
                  maxAgeSeconds: 365 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                /^\/assets\/(?:maplibre|onnxruntime|transformers|ai-worker|summarization-worker)-.*\.(?:js|css)$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'lazy-assets',
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                (/^\/data\/.*\.(?:geojson|json)$/i.test(url.pathname) || /^\/assets\/.*\.geojson$/i.test(url.pathname)),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'geo-data',
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/about$/,
            /^\/methodology$/,
            /^\/legal$/,
            /^\/contact$/,
            /^\/docs$/,
          ],
          navigateFallback: '/index.html',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    build: {
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Le helper de dynamic import de Vite est utilisé par TOUS les
            // `import()` de l'app (App, panels lazy, fallback mobile…).
            // Sans cette règle explicite, Rollup le colocalise dans le plus
            // gros chunk vendor qui l'utilise en interne (deck-gl, à cause
            // des workers @loaders.gl) — ce qui force alors CHAQUE point
            // d'entrée faisant un `import()`, y compris l'entrée légère de
            // la landing, à importer *statiquement* deck-gl (et maplibre en
            // cascade), et donc à se faire modulepreload dans index.html.
            // Isoler ce helper dans son propre micro-chunk supprime ce lien.
            if (id.includes('vite/preload-helper')) return 'vendor-preload-helper';
            if (id.includes('maplibre-gl')) return 'maplibre';
            if (id.includes('node_modules/d3')) return 'd3';
            // Motion (animations) : chargé à la demande (src/utils/motion.ts), jamais dans le lot critique.
            // Le module relais motion-lib.ts va dans le même lot : laissé seul, il est fusionné dans le lot d'entrée,
            // qui importe alors Motion dès le premier affichage.
            if (/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id) || id.endsWith('src/utils/motion-lib.ts')) return 'motion';
            if (id.includes('@huggingface/transformers')) return 'transformers';
            if (id.includes('onnxruntime-web')) return 'onnxruntime';
            // Deck.gl ecosystem — ~750 KB, cached independently from app code.
            // Covered by the SW CacheFirst rule on lazy-assets.
            if (
              id.includes('@deck.gl') ||
              id.includes('@luma.gl') ||
              id.includes('@loaders.gl') ||
              id.includes('@math.gl')
            ) return 'deck-gl';
          },
        },
      },
    },
    server: {
      port: 3001,
      strictPort: true,
    },
  };
});
