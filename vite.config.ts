import { fileURLToPath } from 'node:url';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { handleCandidateHtmlRequest } from './src/client/candidateHtml.ts';

const nestOrigin = 'http://127.0.0.1:3001';

function serveSpaHtml(): Plugin {
  return {
    name: 'serve-spa-html',
    configureServer(server) {
      server.middlewares.use(handleCandidateHtmlRequest);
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
    plugins: mode === 'test' ? [viteReact()] : [serveSpaHtml(), viteReact()],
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
    test: {
      include: ['test/**/*.test.{ts,tsx}'],
      setupFiles: ['./test/support/setup.ts'],
      coverage: {
        provider: 'istanbul',
        reporter: ['text', 'json'],
        reportsDirectory: 'coverage',
        include: [
          'src/**/*.{ts,tsx}',
          'test/support/currentLocationHarness.ts',
          'test/support/nestTestApp.ts',
          'test/support/p1Fixtures.ts',
          'test/support/planAddressFieldHarness.tsx',
          'test/support/planAddressFieldSetup.ts',
          'test/support/testFactories.ts',
        ],
        exclude: ['src/server/common/database/migrations/**'],
      },
    },
  };
});
