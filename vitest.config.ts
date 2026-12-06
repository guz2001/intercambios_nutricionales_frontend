import { defineConfig } from 'vitest/config';

// Tests unitarios del código TypeScript nuevo (src/lib). Corren en Node: el
// navegador (fetch, sessionStorage, window.location) se simula en cada test.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
