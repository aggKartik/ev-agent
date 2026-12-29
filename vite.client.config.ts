import { fileURLToPath } from 'node:url';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const nestOrigin = 'http://127.0.0.1:3001';

function serveCandidateHtml(): Plugin {
  return {
    name: 'serve-candidate-html',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? '/';
        const accept = req.headers.accept ?? '';
        const isHtmlNav =
          accept.includes('text/html') &&
          !url.startsWith('/src/') &&
          !url.startsWith('/@') &&
          !url.startsWith('/node_modules/') &&
          !url.startsWith('/api') &&
          !url.startsWith('/health') &&
          !url.startsWith('/.well-known');
        if (isHtmlNav) {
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
      port: 5173,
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
