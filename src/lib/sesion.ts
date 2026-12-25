/**
 * sesion.ts — Utilidades de sesión para las páginas (login, cabecera privada).
 * La lógica de tokens vive en api.ts; aquí solo hay navegación y DOM.
 */
import { SesionExpiradaError, esperarRefrescoEnCurso, hayRefrescoEnCurso, logout, me } from './api';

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
/**
 * ¿Este clic es una navegación normal a otra página de este sitio? (Sin teclas
 * modificadoras ni pestaña nueva: esas no descargan la página actual.)
 */
export function esNavegacionInterna(
  evento: Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'>,
  enlace: { href: string; target: string; hasAttribute(nombre: string): boolean },
  origen: string,
): boolean {
  if (evento.defaultPrevented || evento.button !== 0) return false;
  if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return false;
  if ((enlace.target && enlace.target !== '_self') || enlace.hasAttribute('download')) return false;
  try {
    return new URL(enlace.href, origen).origin === origen;
  } catch {
    return false;
  }
}

let navegacionProtegida = false;
const ESPERA_MAXIMA_MS = 10_000;

/**
 * Si se pulsa un enlace interno mientras se renuevan los tokens, espera a que
 * termine la renovación y luego navega. Sin esto, salir de la página en ese
 * momento perdería el refresh nuevo y cerraría la sesión (ver
 * esperarRefrescoEnCurso en api.ts). Normalmente la espera es de milisegundos.
 */
export function protegerNavegacion(): void {
  if (navegacionProtegida) return;
  navegacionProtegida = true;
  document.addEventListener('click', (evento) => {
    if (!hayRefrescoEnCurso()) return;
    const enlace = (evento.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!enlace || !esNavegacionInterna(evento, enlace, location.origin)) return;
    evento.preventDefault();
    document.documentElement.setAttribute('aria-busy', 'true');
    // Como mucho ESPERA_MAXIMA_MS: si la renovación se colgara, se navega igual
    const limite = new Promise<void>((listo) => setTimeout(listo, ESPERA_MAXIMA_MS));
    Promise.race([esperarRefrescoEnCurso(), limite]).then(() => location.assign(enlace.href));
  });
}

export async function montarCabecera(): Promise<void> {
  protegerNavegacion(); // todas las páginas privadas tienen cabecera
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
