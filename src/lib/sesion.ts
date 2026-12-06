/**
 * sesion.ts — Utilidades de sesión para las páginas (login, cabecera privada).
 * La lógica de tokens vive en api.ts; aquí solo hay navegación y DOM.
 */
import { SesionExpiradaError, logout, me } from './api';

/** A dónde ir tras iniciar sesión si no hay `next` válido. */
export const DESTINO_POR_DEFECTO = '/pacientes';

/**
 * Devuelve `next` solo si es una ruta interna de este sitio. Evita la
 * "redirección abierta": que un enlace /login?next=https://sitio-falso.com
 * mande a la nutricionista, ya autenticada, a otra web.
 */
export function destinoSeguro(next: string | null | undefined): string {
  if (!next) return DESTINO_POR_DEFECTO;
  // Solo rutas que empiezan por UNA barra: "//evil.com" y "/\evil.com" son otros dominios para el navegador
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return DESTINO_POR_DEFECTO;
  if (next === '/login' || next.startsWith('/login?') || next.startsWith('/login/')) return DESTINO_POR_DEFECTO;
  return next;
}

/** Segundos → "m:ss" para la cuenta atrás del login bloqueado (299 → "4:59"). */
export function formatoEspera(segundos: number): string {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * El bloqueo del login se guarda como "hasta qué instante" (ms) en localStorage:
 * así recargar la página o abrir otra pestaña no reactiva el botón antes de
 * tiempo (el bloqueo del backend sigue vigente). Nunca dispara un intento solo.
 */
const CLAVE_BLOQUEO = 'nutri.login.bloqueo';

export function guardarBloqueoLogin(segundos: number, ahora = Date.now()): number {
  const hasta = ahora + segundos * 1000;
  try {
    localStorage.setItem(CLAVE_BLOQUEO, String(hasta));
  } catch {
    /* sin storage: el bloqueo dura lo que dure la página */
  }
  return hasta;
}

/** Instante (ms) hasta el que sigue bloqueado, o null si no hay bloqueo vigente. */
export function leerBloqueoLogin(ahora = Date.now()): number | null {
  try {
    const hasta = Number(localStorage.getItem(CLAVE_BLOQUEO));
    if (hasta > ahora) return hasta;
    localStorage.removeItem(CLAVE_BLOQUEO);
  } catch {
    /* sin storage */
  }
  return null;
}

/**
 * Pinta el nombre de la nutricionista (/auth/me/) y conecta "Cerrar sesión".
 * Se usa en CabeceraPrivada.astro.
 */
export async function montarCabecera(): Promise<void> {
  const nombre = document.getElementById('nombre-usuario');
  const boton = document.getElementById('btn-logout') as HTMLButtonElement | null;

  boton?.addEventListener('click', async () => {
    boton.disabled = true;
    boton.textContent = 'Cerrando…';
    await logout(); // borra los tokens aunque el backend no responda
    window.location.assign('/login?salida=1');
  });

  try {
    const usuario = await me();
    // textContent: el nombre viene de la API y nunca se interpreta como HTML
    if (nombre) nombre.textContent = usuario.nombre || usuario.username;
  } catch (e) {
    // SesionExpiradaError: api.ts ya está redirigiendo al login, no hay nada que mostrar
    if (!(e instanceof SesionExpiradaError) && nombre) nombre.textContent = '';
  }
}
