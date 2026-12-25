import { defineConfig, devices } from '@playwright/test';
import { API_SIMULADA } from './e2e/backend-simulado';

/**
 * Prueba de extremo a extremo (e2e): un Chromium de verdad contra el build real
 * (con su CSP), servido por `astro preview`. El backend se simula dentro de la
 * prueba (e2e/backend-simulado.ts): no hace falta Django ni base de datos.
 *
 * Se compila en dist-e2e/ para no pisar dist/, y con PUBLIC_API_URL apuntando a
 * un dominio que no existe (.invalid), así nunca toca un backend real.
 */
const PUERTO = 4323;

export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${PUERTO}`,
    viewport: { width: 1280, height: 900 },
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run build -- --outDir dist-e2e && npm run preview -- --outDir dist-e2e --port ${PUERTO} --host 127.0.0.1`,
    url: `http://127.0.0.1:${PUERTO}/`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { PUBLIC_API_URL: API_SIMULADA, PUBLIC_USE_MOCK: 'false' },
  },
});
