import codigoApp from '../scripts/app.js?raw'; // ?raw: Vite entrega el archivo como texto
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  ESPERA_POR_DEFECTO_S,
  SesionExpiradaError,
  _configurarRedireccion,
  _reiniciarEstado,
  apiPrivada,
  apiPublica,
  erroresDeCampos,
  estaAutenticado,
  login,
  logout,
  segundosDeEspera,
} from './api';

// ─── Simulación del navegador ──────────────────────────────────────────────────

const BASE = 'http://api.test/api/';

/** JWT falso (solo importa `exp`): el cliente lo decodifica para renovar antes de que caduque. */
function jwt(nombre: string, segundos = 900): string {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + segundos, n: nombre }));
  return `cabecera.${payload}.firma`;
}

function respuesta(status: number, cuerpo?: unknown, cabeceras: Record<string, string> = {}): Response {
  return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json', ...cabeceras },
  });
}

interface Llamada {
  url: string;
  metodo: string;
  auth: string | null;
  cuerpo: unknown;
}

let llamadas: Llamada[];
let almacen: Map<string, string>;
let redirecciones: string[];

/** Instala un fetch falso; `responder` decide la respuesta de cada petición. */
function simularFetch(responder: (l: Llamada) => Response | Promise<Response>): void {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const cabeceras = (init.headers ?? {}) as Record<string, string>;
    const l: Llamada = {
      url,
      metodo: init.method ?? 'GET',
      auth: cabeceras.Authorization ?? null,
      cuerpo: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    llamadas.push(l);
    return responder(l);
  }));
}

const ruta = (l: Llamada) => l.url.replace(BASE, '');
const refreshes = () => llamadas.filter((l) => ruta(l) === 'auth/token/refresh/');

beforeEach(() => {
  llamadas = [];
  almacen = new Map();
  redirecciones = [];
  _reiniciarEstado();
  vi.stubEnv('PUBLIC_API_URL', BASE);
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => almacen.get(k) ?? null,
    setItem: (k: string, v: string) => void almacen.set(k, v),
    removeItem: (k: string) => void almacen.delete(k),
  });
  vi.stubGlobal('window', { location: { pathname: '/pacientes', search: '?q=ana' } });
  _configurarRedireccion((d) => redirecciones.push(d));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('refresh único compartido', () => {
  it('varias peticiones simultáneas sin access comparten UNA sola llamada de refresh', async () => {
    almacen.set('nutri.refresh', 'refresh-1');
    const nuevo = jwt('nuevo');
    simularFetch(async (l) => {
      if (ruta(l) === 'auth/token/refresh/') {
        await new Promise((r) => setTimeout(r, 10)); // el refresh tarda: las demás deben esperarlo
        return respuesta(200, { access: nuevo, refresh: 'refresh-2' });
      }
      return respuesta(200, { ok: ruta(l) });
    });

    const resultados = await Promise.all([
      apiPrivada('pacientes/'),
      apiPrivada('pacientes/1/'),
      apiPrivada('auth/me/'),
    ]);

    expect(resultados).toHaveLength(3);
    expect(refreshes()).toHaveLength(1);
    expect(refreshes()[0].cuerpo).toEqual({ refresh: 'refresh-1' });
    expect(llamadas.filter((l) => ruta(l) !== 'auth/token/refresh/').every((l) => l.auth === `Bearer ${nuevo}`)).toBe(true);
    expect(almacen.get('nutri.refresh')).toBe('refresh-2'); // guarda el refresh ROTADO
  });

  it('varios 401 simultáneos con el mismo access también comparten un solo refresh', async () => {
    const viejo = jwt('viejo');
    const nuevo = jwt('nuevo');
    simularFetch(async (l) => {
      if (ruta(l) === 'auth/token/refresh/') {
        await new Promise((r) => setTimeout(r, 10));
        return respuesta(200, { access: nuevo, refresh: 'refresh-2' });
      }
      return l.auth === `Bearer ${viejo}` ? respuesta(401, { detail: 'Token is invalid' }) : respuesta(200, {});
    });
    // Sesión iniciada con un access que el backend ya rechaza
    simularLogin(viejo, 'refresh-1');
    await login('ana', 'x');

    await Promise.all([apiPrivada('pacientes/'), apiPrivada('pacientes/2/'), apiPrivada('valoraciones/3/')]);

    expect(refreshes()).toHaveLength(1);
    expect(redirecciones).toEqual([]);
  });
});

/** Hace que el siguiente POST a auth/token/ devuelva estos tokens (resto: el fetch actual). */
type FetchFalso = (url: string, init?: RequestInit) => Promise<Response>;

function simularLogin(access: string, refresh: string): void {
  const previo = vi.mocked(globalThis.fetch as unknown as FetchFalso);
  const original = previo.getMockImplementation()!;
  previo.mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('auth/token/')) return respuesta(200, { access, refresh });
    return original(url, init);
  });
}

describe('reintento tras 401', () => {
  it('renueva una vez y repite la petición una vez', async () => {
    const viejo = jwt('viejo');
    const nuevo = jwt('nuevo');
    simularFetch((l) => {
      if (ruta(l) === 'auth/token/refresh/') return respuesta(200, { access: nuevo, refresh: 'refresh-2' });
      return l.auth === `Bearer ${nuevo}` ? respuesta(200, { id: 1 }) : respuesta(401, {});
    });
    simularLogin(viejo, 'refresh-1');
    await login('ana', 'x');
    llamadas = [];

    await expect(apiPrivada('pacientes/1/')).resolves.toEqual({ id: 1 });
    expect(llamadas.map(ruta)).toEqual(['pacientes/1/', 'auth/token/refresh/', 'pacientes/1/']);
  });

  it('si el reintento vuelve a dar 401 no entra en bucle: cierra la sesión', async () => {
    simularFetch((l) =>
      ruta(l) === 'auth/token/refresh/' ? respuesta(200, { access: jwt('n'), refresh: 'refresh-2' }) : respuesta(401, {}),
    );
    simularLogin(jwt('viejo'), 'refresh-1');
    await login('ana', 'x');

    await expect(apiPrivada('pacientes/')).rejects.toBeInstanceOf(SesionExpiradaError);
    expect(refreshes()).toHaveLength(1);
    expect(llamadas.filter((l) => ruta(l) === 'pacientes/')).toHaveLength(2); // original + UN reintento
    expect(redirecciones).toHaveLength(1);
  });
});

describe('cierre de sesión si el refresh falla', () => {
  it('borra los tokens y redirige UNA vez a /login con next y el aviso de sesión expirada', async () => {
    almacen.set('nutri.refresh', 'refresh-rotado-por-otra-pestana');
    simularFetch((l) =>
      ruta(l) === 'auth/token/refresh/' ? respuesta(401, { detail: 'Token is blacklisted' }) : respuesta(200, {}),
    );

    const resultados = await Promise.allSettled([apiPrivada('pacientes/'), apiPrivada('auth/me/')]);

    expect(resultados.every((r) => r.status === 'rejected' && r.reason instanceof SesionExpiradaError)).toBe(true);
    expect(refreshes()).toHaveLength(1);
    expect(almacen.has('nutri.refresh')).toBe(false);
    expect(estaAutenticado()).toBe(false);
    expect(redirecciones).toEqual([`/login?next=${encodeURIComponent('/pacientes?q=ana')}&expirada=1`]);
  });

  it('sin sesión guardada redirige al login sin el aviso de expiración y sin llamar al backend', async () => {
    simularFetch(() => respuesta(200, {}));

    await expect(apiPrivada('pacientes/')).rejects.toBeInstanceOf(SesionExpiradaError);
    expect(llamadas).toHaveLength(0);
    expect(redirecciones).toEqual([`/login?next=${encodeURIComponent('/pacientes?q=ana')}`]);
  });
});

describe('el catálogo nunca envía Authorization', () => {
  it('apiPublica no añade el token aunque haya sesión', async () => {
    simularFetch(() => respuesta(200, { results: [] }));
    simularLogin(jwt('a'), 'refresh-1');
    await login('ana', 'x');
    llamadas = [];

    await apiPublica('alimentos/?q=arroz');
    await apiPublica('grupos/?poblacion=adultos');

    expect(llamadas).toHaveLength(2);
    expect(llamadas.every((l) => l.auth === null)).toBe(true);
  });

  it('el catálogo actual (src/scripts/app.js) no envía cabeceras de autenticación', () => {
    expect(codigoApp).toContain('getJSON'); // de verdad se leyó app.js
    expect(codigoApp).not.toMatch(/Authorization|Bearer/);
  });
});

describe('errores 400', () => {
  it('convierte el cuerpo de DRF en { campo: [mensajes] }', () => {
    expect(erroresDeCampos({ numero_documento: ['Ya existe un paciente con este documento.'], talla_cm: 'Fuera de rango' }))
      .toEqual({ numero_documento: ['Ya existe un paciente con este documento.'], talla_cm: ['Fuera de rango'] });
    expect(erroresDeCampos({ non_field_errors: ['Fecha inválida'] })).toEqual({ non_field_errors: ['Fecha inválida'] });
    expect(erroresDeCampos({ detail: 'Algo falló' })).toEqual({ non_field_errors: ['Algo falló'] });
    expect(erroresDeCampos(['Error general'])).toEqual({ non_field_errors: ['Error general'] });
    expect(erroresDeCampos({ direccion: { ciudad: ['Obligatoria'] } })).toEqual({ direccion: ['Obligatoria'] });
    expect(erroresDeCampos(null)).toEqual({});
  });

  it('apiPrivada lanza ApiError 400 con los errores por campo', async () => {
    almacen.set('nutri.refresh', 'refresh-1');
    simularFetch((l) =>
      ruta(l) === 'auth/token/refresh/'
        ? respuesta(200, { access: jwt('a'), refresh: 'refresh-2' })
        : respuesta(400, { paciente: ['El paciente está inactivo.'] }),
    );

    const error = (await apiPrivada('pacientes/1/valoraciones/', { metodo: 'POST', cuerpo: {} }).catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.campos).toEqual({ paciente: ['El paciente está inactivo.'] });
  });

  it('un 404 se muestra como "No encontrado"', async () => {
    almacen.set('nutri.refresh', 'refresh-1');
    simularFetch((l) =>
      ruta(l) === 'auth/token/refresh/' ? respuesta(200, { access: jwt('a'), refresh: 'r2' }) : respuesta(404, { detail: 'No encontrado.' }),
    );
    await expect(apiPrivada('pacientes/999/')).rejects.toMatchObject({ status: 404, message: 'No encontrado' });
  });
});

describe('login y logout', () => {
  it('login con credenciales inválidas da un mensaje propio en español', async () => {
    simularFetch(() => respuesta(401, { detail: 'No active account found with the given credentials' }));
    await expect(login('ana', 'mala')).rejects.toMatchObject({ status: 401, message: 'Usuario o contraseña incorrectos' });
    expect(estaAutenticado()).toBe(false);
  });

  it('logout borra los tokens aunque la llamada al backend falle', async () => {
    simularFetch(() => respuesta(200, {}));
    simularLogin(jwt('a'), 'refresh-1');
    await login('ana', 'x');
    expect(estaAutenticado()).toBe(true);

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('sin red'); }));
    await logout();

    expect(estaAutenticado()).toBe(false);
    expect(almacen.has('nutri.refresh')).toBe(false);
  });

  it('logout envía el refresh a /auth/logout/ sin cabecera Authorization', async () => {
    simularFetch(() => respuesta(200, {}));
    simularLogin(jwt('a'), 'refresh-1');
    await login('ana', 'x');
    llamadas = [];

    await logout();
    expect(llamadas).toEqual([{ url: `${BASE}auth/logout/`, metodo: 'POST', auth: null, cuerpo: { refresh: 'refresh-1' } }]);
  });
});

describe('login con demasiados intentos (429)', () => {
  const DETAIL = 'Demasiados intentos de inicio de sesión. Inténtalo de nuevo en 299 segundos.';

  it('429 con Retry-After: usa la cabecera y muestra el detail tal cual, sin reintentar', async () => {
    simularFetch(() => respuesta(429, { detail: DETAIL }, { 'Retry-After': '300' }));
    const err = (await login('ana', 'x').catch((e) => e)) as ApiError;

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(429);
    expect(err.message).toBe(DETAIL);
    expect(err.message).not.toMatch(/incorrect/i);
    expect(err.reintentarEn).toBe(300); // la cabecera manda sobre el número del texto
    expect(llamadas).toHaveLength(1); // un solo intento: nunca se reintenta
    expect(estaAutenticado()).toBe(false);
  });

  it('429 sin Retry-After: usa el número del detail', async () => {
    simularFetch(() => respuesta(429, { detail: DETAIL }));
    const err = (await login('ana', 'x').catch((e) => e)) as ApiError;

    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(DETAIL);
    expect(err.reintentarEn).toBe(299);
    expect(llamadas).toHaveLength(1);
  });

  it('429 sin cabecera ni número en el detail: espera 60 s', async () => {
    simularFetch(() => respuesta(429, {}));
    const err = (await login('ana', 'x').catch((e) => e)) as ApiError;
    expect(err.reintentarEn).toBe(ESPERA_POR_DEFECTO_S);
    expect(ESPERA_POR_DEFECTO_S).toBe(60);
    expect(err.message).toBe('Demasiados intentos. Espera un momento antes de volver a intentarlo');
    expect(err.message).not.toBe('Error 429');
  });

  it('un 429 en cualquier ruta privada usa el detail y Retry-After (no "Error 429")', async () => {
    almacen.set('nutri.refresh', 'refresh-1');
    simularFetch((l) =>
      ruta(l) === 'auth/token/refresh/'
        ? respuesta(200, { access: jwt('a'), refresh: 'r2' })
        : respuesta(429, { detail: 'Espera 30 segundos.' }, { 'Retry-After': '30' }),
    );
    await expect(apiPrivada('pacientes/')).rejects.toMatchObject({ status: 429, message: 'Espera 30 segundos.', reintentarEn: 30 });
  });

  it('Retry-After que no es un número entero se ignora', () => {
    expect(segundosDeEspera('Wed, 21 Oct 2026 07:28:00 GMT', 'en 45 segundos')).toBe(45);
    expect(segundosDeEspera('abc', null)).toBe(60);
    expect(segundosDeEspera('0', null)).toBe(60);
    expect(segundosDeEspera(' 120 ', null)).toBe(120);
  });

  it('el 401 sigue mostrando su mensaje de siempre', async () => {
    simularFetch(() => respuesta(401, { detail: 'No active account found with the given credentials' }));
    const err = (await login('ana', 'mala').catch((e) => e)) as ApiError;
    expect(err.reintentarEn).toBeNull();
    expect(err).toMatchObject({ status: 401, message: 'Usuario o contraseña incorrectos' });
  });
});
