// @ts-check
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';

const env = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), '');

// En desarrollo, /api/* se reenvía a nutricio_backend (Django) para evitar CORS.
// En producción define PUBLIC_API_URL (URL absoluta) o sirve ambos tras el mismo dominio.
const BACKEND = env.BACKEND_URL || 'http://127.0.0.1:8000';

/**
 * Origen del API para connect-src de la CSP ("https://api.ejemplo.com").
 * Si PUBLIC_API_URL está vacío o es relativo (/api/), las peticiones van al
 * mismo dominio y basta con 'self'.
 */
function origenApi(url) {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null; // relativa: mismo origen
  }
}
const API = origenApi(env.PUBLIC_API_URL);

// https://astro.build/config
export default defineConfig({
  security: {
    /**
     * Content-Security-Policy. Astro la escribe en un <meta> de cada página al
     * hacer `astro build` (en `astro dev` no se aplica) y calcula SOLO los hashes
     * de los <script> y <style> en línea que genera, incluidos los is:inline de
     * Base.astro e index.astro: si alguien cambia uno, su hash cambia solo.
     */
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        `connect-src 'self'${API ? ` ${API}` : ''}`, // fetch al backend
        'font-src https://fonts.gstatic.com', // archivos de Google Fonts
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
      scriptDirective: {
        resources: ["'self'"],
      },
      styleDirective: {
        resources: [
          "'self'",
          'https://fonts.googleapis.com', // hoja de estilos de Google Fonts
          // Atributos style="…" (no <style>): el catálogo (app.js) los usa para
          // anchos calculados, p. ej. la barra de macronutrientes. Solo afecta a
          // style-src-attr; los <style> siguen exigiendo hash.
          { resource: "'unsafe-inline'", kind: 'attribute' },
        ],
      },
    },
  },
  vite: {
    server: {
      proxy: {
        '/api': { target: BACKEND, changeOrigin: true },
      },
      allowedHosts: [],
    },
  },
});
