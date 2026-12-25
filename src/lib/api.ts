/**
 * api.ts — Cliente de la API de nutricio_backend con sesión JWT.
 *
 * Dónde viven los tokens (decisión de la Fase 0, opción A):
 *  - access  → solo en memoria (variable de este módulo). Se pierde al recargar
 *              la página, y está bien: se pide otro con el refresh.
 *  - refresh → sessionStorage. Sobrevive a recargar, pero se borra al cerrar la
 *              pestaña, y cada pestaña tiene su propia sesión.
 *
 * Reglas del contrato que este archivo respeta:
 *  - El catálogo (alimentos, grupos) es público: NUNCA se le envía el token,
 *    porque un token caducado haría que respondiera 401.
 *  - El refresh ROTA: cada refresh sirve una sola vez. Si dos peticiones
 *    renovaran a la vez, la segunda usaría un refresh ya invalidado y cerraría
 *    la sesión. Por eso todas comparten UNA sola promesa de refresh en curso.
 */

// ─── Tipos ─────────────────────────────────────────────────────────────────────

/** Errores por campo, listos para pintar junto a cada input: { campo: [mensajes] } */
export type ErroresCampos = Record<string, string[]>;

export interface Usuario {
  id: number;
  username: string;
  nombre: string;
  email: string;
}

export interface Pagina<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/**
 * Error de la API con un mensaje en español y, si es un 400, los errores por campo.
 * `reintentarEn`: solo en un 429 (demasiados intentos), los segundos que hay que
 * esperar antes de volver a intentarlo (de la cabecera Retry-After). Si no, null.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly campos: ErroresCampos;
  readonly reintentarEn: number | null;

  constructor(status: number, mensaje: string, campos: ErroresCampos = {}, reintentarEn: number | null = null) {
    super(mensaje);
    this.name = 'ApiError';
    this.status = status;
    this.campos = campos;
    this.reintentarEn = reintentarEn;
  }
}

/**
 * La sesión terminó (no hay sesión o el refresh falló). Ya se está redirigiendo
 * a /login: quien la reciba no debe mostrar nada más ni escribir en consola.
 */
export class SesionExpiradaError extends ApiError {
  constructor() {
    super(401, 'Tu sesión expiró, vuelve a iniciar sesión');
    this.name = 'SesionExpiradaError';
  }
}

/** Espera por defecto si el 429 no dice cuánto esperar. */
export const ESPERA_POR_DEFECTO_S = 60;

/**
 * Cuántos segundos esperar tras un 429 (hoy solo lo da el login):
 *  1. la cabecera Retry-After, si es un número entero de segundos;
 *  2. si no, el primer número que aparezca en el `detail` ("…en 299 segundos.");
 *  3. si tampoco, ESPERA_POR_DEFECTO_S.
 */
export function segundosDeEspera(retryAfter: string | null, detail: string | null | undefined): number {
  const cabecera = retryAfter?.trim() ?? '';
  if (/^\d+$/.test(cabecera) && Number(cabecera) > 0) return Number(cabecera);
  const enTexto = /\d+/.exec(detail ?? '')?.[0];
  if (enTexto && Number(enTexto) > 0) return Number(enTexto);
  return ESPERA_POR_DEFECTO_S;
}

// ─── Configuración ─────────────────────────────────────────────────────────────

const CLAVE_REFRESH = 'nutri.refresh';
/** Margen para renovar el access ANTES de que caduque y evitar 401 innecesarios. */
const MARGEN_EXPIRACION_MS = 30_000;

/**
 * URL base con barra final. Se lee en cada llamada (no al cargar el módulo)
 * para que los tests puedan cambiarla. Sin PUBLIC_API_URL se usa '/api/', que
 * en local reenvía el proxy de Vite (astro.config.mjs) al backend.
 */
function urlBase(): string {
  const base = import.meta.env.PUBLIC_API_URL || '/api/';
  return base.endsWith('/') ? base : `${base}/`;
}

function url(ruta: string): string {
  return urlBase() + ruta.replace(/^\//, '');
}

/** A dónde mandar al usuario cuando la sesión termina. Reemplazable en tests. */
let redirigir = (destino: string): void => {
  window.location.assign(destino);
};

/** Solo para tests: sustituye la redirección del navegador. */
export function _configurarRedireccion(fn: (destino: string) => void): void {
  redirigir = fn;
}

// ─── Almacenamiento de tokens ──────────────────────────────────────────────────

let accessEnMemoria: string | null = null;
let refrescoEnCurso: Promise<string> | null = null;
let redirigiendo = false;

function leerRefresh(): string | null {
  try {
    return sessionStorage.getItem(CLAVE_REFRESH);
  } catch {
    return null; // navegador sin storage (modo privado estricto)
  }
}

function guardarTokens(access: string, refresh: string): void {
  accessEnMemoria = access;
  try {
    sessionStorage.setItem(CLAVE_REFRESH, refresh);
  } catch {
    /* sin storage: la sesión durará lo que dure la página */
  }
}

function borrarTokens(): void {
  accessEnMemoria = null;
  try {
    sessionStorage.removeItem(CLAVE_REFRESH);
  } catch {
    /* nada que borrar */
  }
}

/** Solo para tests: vuelve al estado inicial del módulo. */
export function _reiniciarEstado(): void {
  accessEnMemoria = null;
  refrescoEnCurso = null;
  redirigiendo = false;
}

/** ¿Caduca este JWT dentro del margen? Si no se puede leer, se asume que no. */
function caducaPronto(token: string): boolean {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload)) as { exp?: number };
    return typeof exp === 'number' && exp * 1000 - Date.now() < MARGEN_EXPIRACION_MS;
  } catch {
    return false; // el backend dirá con un 401 si no vale
  }
}

// ─── Conversión de errores ─────────────────────────────────────────────────────

/** Aplana cualquier valor de error de DRF (texto, lista u objeto anidado) a textos. */
function aTextos(valor: unknown): string[] {
  if (valor == null) return [];
  if (Array.isArray(valor)) return valor.flatMap(aTextos);
  if (typeof valor === 'object') return Object.values(valor as Record<string, unknown>).flatMap(aTextos);
  return [String(valor)];
}

/**
 * Convierte el cuerpo de un 400 de DRF en { campo: [mensajes] }.
 *  {"numero_documento": ["Ya existe."]}  → igual
 *  {"non_field_errors": ["..."]}          → igual (errores generales del formulario)
 *  {"detail": "..."}                      → { non_field_errors: ["..."] }
 *  ["..."] o "..."                        → { non_field_errors: [...] }
 */
export function erroresDeCampos(cuerpo: unknown): ErroresCampos {
  if (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)) {
    const errores: ErroresCampos = {};
    for (const [campo, valor] of Object.entries(cuerpo as Record<string, unknown>)) {
      const textos = aTextos(valor);
      if (!textos.length) continue;
      const clave = campo === 'detail' ? 'non_field_errors' : campo;
      errores[clave] = [...(errores[clave] ?? []), ...textos];
    }
    return errores;
  }
  const textos = aTextos(cuerpo);
  return textos.length ? { non_field_errors: textos } : {};
}

const MENSAJES: Record<number, string> = {
  400: 'Revisa los datos del formulario',
  401: 'Tu sesión expiró, vuelve a iniciar sesión',
  403: 'No tienes permiso para esta acción',
  404: 'No encontrado',
  429: 'Demasiados intentos. Espera un momento antes de volver a intentarlo',
};

async function leerCuerpo(res: Response): Promise<unknown> {
  if (res.status === 204) return null;
  const texto = await res.text();
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return texto; // p. ej. la página HTML de error de Django
  }
}

/** El `detail` de un cuerpo de error de DRF, si lo trae. */
function detalle(cuerpo: unknown): string | null {
  if (cuerpo && typeof cuerpo === 'object' && 'detail' in cuerpo) {
    const d = (cuerpo as { detail: unknown }).detail;
    return d == null || d === '' ? null : String(d);
  }
  return null;
}

async function errorDeRespuesta(res: Response): Promise<ApiError> {
  const cuerpo = await leerCuerpo(res);
  if (res.status === 429) {
    // Demasiados intentos: el detail del backend ya viene en español y dice cuánto esperar
    const texto = detalle(cuerpo);
    return new ApiError(429, texto ?? MENSAJES[429], {}, segundosDeEspera(res.headers.get('Retry-After'), texto));
  }
  const mensaje = MENSAJES[res.status] ?? (res.status >= 500 ? 'Error del servidor, inténtalo más tarde' : `Error ${res.status}`);
  return new ApiError(res.status, mensaje, res.status === 400 ? erroresDeCampos(cuerpo) : {});
}

// ─── Peticiones ────────────────────────────────────────────────────────────────

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface Opciones {
  metodo?: Metodo;
  cuerpo?: unknown;
}

async function enviar(ruta: string, { metodo = 'GET', cuerpo }: Opciones, access?: string): Promise<Response> {
  const cabeceras: Record<string, string> = { Accept: 'application/json' };
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  if (access) cabeceras.Authorization = `Bearer ${access}`;
  try {
    return await fetch(url(ruta), {
      method: metodo,
      headers: cabeceras,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ApiError(0, 'No pudimos conectar con el servidor');
  }
}

/**
 * Petición al catálogo público (alimentos, grupos). Nunca lleva Authorization.
 */
export async function apiPublica<T>(ruta: string): Promise<T> {
  const res = await enviar(ruta, {});
  if (!res.ok) throw await errorDeRespuesta(res);
  return (await leerCuerpo(res)) as T;
}

/**
 * Termina la sesión y manda al login UNA sola vez, aunque fallen varias
 * peticiones a la vez. `next` guarda la página actual para volver a ella.
 */
function sesionTerminada(expirada: boolean): never {
  borrarTokens();
  if (!redirigiendo && typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    redirigiendo = true;
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    redirigir(`/login?next=${next}${expirada ? '&expirada=1' : ''}`);
  }
  throw new SesionExpiradaError();
}

/**
 * Pide un access nuevo con el refresh y guarda el refresh NUEVO (rotación).
 * Si ya hay un refresh en curso, devuelve esa misma promesa: así nunca se usan
 * dos veces el mismo refresh.
 */
function refrescar(): Promise<string> {
  if (refrescoEnCurso) return refrescoEnCurso;

  refrescoEnCurso = (async () => {
    const refresh = leerRefresh();
    if (!refresh) sesionTerminada(false);
    const res = await enviar('auth/token/refresh/', { metodo: 'POST', cuerpo: { refresh } }).catch(() => null);
    if (!res || !res.ok) sesionTerminada(true); // caducado, en blacklist o ya rotado por otra pestaña
    const datos = (await res.json()) as { access: string; refresh?: string };
    guardarTokens(datos.access, datos.refresh ?? refresh);
    return datos.access;
  })().finally(() => {
    refrescoEnCurso = null;
  });

  return refrescoEnCurso;
}

/** Access válido: el de memoria si no caduca pronto; si no, uno renovado. */
async function accessVigente(): Promise<string> {
  if (accessEnMemoria && !caducaPronto(accessEnMemoria)) return accessEnMemoria;
  return refrescar();
}

/**
 * Petición a una ruta privada (pacientes, valoraciones, auth/me).
 * Ante un 401 renueva UNA vez y repite la petición UNA vez.
 */
export async function apiPrivada<T>(ruta: string, opciones: Opciones = {}): Promise<T> {
  const usado = await accessVigente();
  let res = await enviar(ruta, opciones, usado);

  if (res.status === 401) {
    // Si otra petición ya renovó mientras esta viajaba, basta con usar el token
    // nuevo; solo se renueva si el token rechazado sigue siendo el actual.
    const nuevo = accessEnMemoria && accessEnMemoria !== usado ? accessEnMemoria : await refrescar();
    res = await enviar(ruta, opciones, nuevo);
    if (res.status === 401) sesionTerminada(true); // ni con token nuevo: no insistir (sin bucles)
  }

  if (!res.ok) throw await errorDeRespuesta(res);
  return (await leerCuerpo(res)) as T;
}

// ─── Sesión ────────────────────────────────────────────────────────────────────

/**
 * Inicia sesión. Hace UNA sola petición y nunca reintenta: cada intento cuenta
 * para el límite del backend.
 *  - 401 → ApiError "Usuario o contraseña incorrectos".
 *  - 429 → ApiError con el `detail` del backend y `reintentarEn` (segundos de espera).
 */
export async function login(username: string, password: string): Promise<void> {
  const res = await enviar('auth/token/', { metodo: 'POST', cuerpo: { username, password } });
  if (res.status === 401) throw new ApiError(401, 'Usuario o contraseña incorrectos');
  if (!res.ok) throw await errorDeRespuesta(res);
  const datos = (await res.json()) as { access: string; refresh: string };
  redirigiendo = false;
  guardarTokens(datos.access, datos.refresh);
}

/**
 * Cierra la sesión: pone el refresh en la blacklist del backend y borra los
 * tokens SIEMPRE, aunque la llamada falle (sin red, refresh ya caducado…).
 */
export async function logout(): Promise<void> {
  const refresh = leerRefresh();
  try {
    if (refresh) await enviar('auth/logout/', { metodo: 'POST', cuerpo: { refresh } });
  } catch {
    /* da igual: el access caduca solo en 15 min y aquí lo borramos */
  } finally {
    borrarTokens();
  }
}

/** Datos de la nutricionista con sesión iniciada. */
export function me(): Promise<Usuario> {
  return apiPrivada<Usuario>('auth/me/');
}

/**
 * Espera a que termine la renovación de tokens en curso, si la hay (nunca falla).
 *
 * Por qué hace falta: el backend invalida el refresh usado en cuanto lo recibe.
 * Si la página se abandona mientras la renovación viaja, el refresh NUEVO de la
 * respuesta se pierde y la página siguiente solo tiene el viejo, ya inválido:
 * la sesión se cerraría. sesion.ts usa esto para retrasar la navegación.
 */
export function esperarRefrescoEnCurso(): Promise<void> {
  return refrescoEnCurso ? refrescoEnCurso.then(() => undefined, () => undefined) : Promise.resolve();
}

/** ¿Hay una renovación de tokens viajando ahora mismo? */
export const hayRefrescoEnCurso = (): boolean => refrescoEnCurso !== null;

/**
 * ¿Hay sesión guardada? Es una comprobación local y rápida (no llama al
 * backend): sirve para decidir si redirigir al login antes de pintar nada.
 * Si el refresh guardado ya no vale, la primera petición privada lo detectará.
 */
export function estaAutenticado(): boolean {
  return Boolean(accessEnMemoria || leerRefresh());
}
