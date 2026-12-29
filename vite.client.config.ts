import { fileURLToPath } from 'node:url';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const nestOrigin = 'http://127.0.0.1:3001';

const ASSET_PREFIXES = [
  '/src/',
  '/@',
  '/node_modules/',
  '/api',
  '/health',
  '/.well-known',
];

function isCandidateHtmlNavigation(url: string, accept: string) {
  return (
    accept.includes('text/html') &&
    ASSET_PREFIXES.every((prefix) => !url.startsWith(prefix))
  );
}

function serveCandidateHtml(): Plugin {
  return {
    name: 'serve-candidate-html',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? '/';
        const accept = req.headers.accept ?? '';
        if (isCandidateHtmlNavigation(url, accept)) {
          req.url = '/client.html';
        }
        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const publishableKey =
    env.VITE_CLERK_PUBLISHABLE_KEY || env.CLERK_PUBLISHABLE_KEY || '';

  return {
    appType: 'spa',
    envPrefix: ['VITE_'],
    publicDir: 'public',
    define: {
      'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY':
        JSON.stringify(publishableKey),
    },
    resolve: {
      tsconfigPaths: true,
      dedupe: ['react', 'react-dom'],
    },
    plugins: [serveCandidateHtml(), viteReact()],
    server: {
      port: 3000,
      strictPort: true,
      host: '127.0.0.1',
      proxy: {
        '/api': nestOrigin,
        '/health': nestOrigin,
        '/.well-known': nestOrigin,
      },
    },
    build: {
      outDir: 'dist-client',
      emptyOutDir: true,
      rollupOptions: {
        input: fileURLToPath(new URL('./client.html', import.meta.url)),
      },
    },
  };
});
