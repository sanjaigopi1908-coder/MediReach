import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    // Resolves the "@/*" path alias straight from tsconfig.json.
    tsconfigPaths: true,
    alias: {
      // See tests/stubs/server-only.ts: lets server services be tested at all.
      'server-only': path.resolve(here, 'tests/stubs/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    globals: false,
    coverage: {
      provider: 'v8',
      include: ['src/lib/**', 'src/services/**'],
      reporter: ['text-summary'],
    },
  },
});
