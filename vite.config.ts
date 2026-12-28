import { fileURLToPath } from 'node:url';
import { devtools } from '@tanstack/devtools-vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';
import { browserSecurityHeaders } from './src/server/platform/browserSecurity.ts';

const pgNativeStub = fileURLToPath(
  new URL('./src/server/platform/db/pgNativeStub.ts', import.meta.url),
);

const config = defineConfig(({ mode }) => ({
  resolve: {
    tsconfigPaths: true,
    dedupe: ['react', 'react-dom'],
    alias: {
      'pg-native': pgNativeStub,
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      // Istanbul-format because fallow's CRAP scoring reads
      // coverage-final.json (v8 native format isn't supported).
      provider: 'istanbul',
      reporter: ['text', 'json'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        'src/routeTree.gen.ts',
        'src/server/platform/db/migrations/**',
      ],
    },
  },
  plugins:
    mode === 'test'
      ? [viteReact()]
      : [
          devtools(),
          tanstackStart(),
          nitro({
            preset: 'bun',
            routeRules:
              mode === 'production'
                ? { '/**': { headers: browserSecurityHeaders } }
                : {},
          }),
          viteReact(),
        ],
}));

export default config;
