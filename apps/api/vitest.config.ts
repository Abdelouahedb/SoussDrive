import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Les paquets CommonJS se chargent comme sous Node, comme dans l'API. Sinon Vitest enveloppe
    // OpenCV.js, qui s'exporte comme une promesse, dans un objet « thenable » et son import échoue.
    deps: { interopDefault: false },
  },
});
