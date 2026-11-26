import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Les tests appellent de vrais services en ligne (OSRM) : on leur laisse du temps.
    testTimeout: 30_000,
  },
});
