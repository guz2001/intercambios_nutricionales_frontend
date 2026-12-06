/**
 * ui.ts — Piezas de interfaz compartidas por las páginas de pacientes.
 *
 * REGLA DE SEGURIDAD: todo texto (de la API o del usuario: nombres, notas
 * clínicas…) se pinta con textContent o como nodo de texto. Aquí no se usa
 * innerHTML en ningún sitio, así que un nombre como "<img onerror=…>" se ve
 * tal cual y nunca se ejecuta. Un test lo comprueba.
 */
import { ApiError, SesionExpiradaError, type ErroresCampos } from './api';

type Hijo = Node | string | number | null | undefined | false;

interface Props {
  class?: string;
  text?: string;
  attrs?: Record<string, string | number | boolean | undefined>;
  on?: Partial<Record<keyof HTMLElementEventMap, (e: Event) => void>>;
}

/**
 * Crea un elemento. Los hijos de tipo string se añaden como NODOS DE TEXTO
 * (nunca se interpretan como HTML).
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...hijos: Hijo[]
): HTMLElementTagNameMap[K] {
  const nodo = document.createElement(tag);
  if (props.class) nodo.className = props.class;
  if (props.text !== undefined) nodo.textContent = props.text;
  for (const [nombre, valor] of Object.entries(props.attrs ?? {})) {
    if (valor === undefined || valor === false) continue;
    nodo.setAttribute(nombre, valor === true ? '' : String(valor));
  }
  for (const [evento, fn] of Object.entries(props.on ?? {})) {
    if (fn) nodo.addEventListener(evento, fn);
  }
  for (const hijo of hijos) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    nodo.append(typeof hijo === 'number' ? String(hijo) : hijo);
  }
  return nodo;
}

/** document.getElementById que falla con un mensaje claro si el id no existe. */
export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const nodo = document.getElementById(id);
  if (!nodo) throw new Error(`Falta el elemento #${id}`);
  return nodo as T;
}

// ─── Errores ───────────────────────────────────────────────────────────────────

/** La sesión terminó y api.ts ya está llevando al login: no hay que mostrar nada. */
export const esSesionExpirada = (e: unknown) => e instanceof SesionExpiradaError;

export function mensajeDeError(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';
}

export const esNoEncontrado = (e: unknown) => e instanceof ApiError && e.status === 404;

// ─── Estados: cargando, vacío y error ─────────────────────────────────────────

interface Accion {
  texto: string;
  href?: string;
  alHacer?: () => void;
}

/**
 * Sustituye el contenido de `contenedor` por un mensaje de estado.
 * role="status" para cargando/vacío y role="alert" para error.
 */
export function pintarEstado(
  contenedor: HTMLElement,
  tipo: 'cargando' | 'vacio' | 'error',
  texto: string,
  accion?: Accion,
): void {
  const boton = accion
    ? accion.href
      ? el('a', { class: 'btn btn-verde', text: accion.texto, attrs: { href: accion.href } })
      : el('button', { class: 'btn', text: accion.texto, attrs: { type: 'button' }, on: { click: () => accion.alHacer?.() } })
    : null;
  contenedor.replaceChildren(
    el(
      'div',
      { class: `estado estado-${tipo}`, attrs: { role: tipo === 'error' ? 'alert' : 'status' } },
      tipo === 'cargando' ? el('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }) : null,
      el('p', { text: texto }),
      boton,
    ),
  );
  contenedor.setAttribute('aria-busy', String(tipo === 'cargando'));
}

// ─── Errores de formulario ────────────────────────────────────────────────────

/**
 * Pinta { campo: [mensajes] } junto a cada campo. Convención de las páginas:
 * el input tiene name="campo" y el mensaje va en <p id="error-campo">.
 * Lo que no tiene campo propio (non_field_errors, paciente…) va a `general`.
 * Devuelve true si pintó algo y pone el foco en el primer campo con error.
 */
export function pintarErrores(form: HTMLFormElement, errores: ErroresCampos, general: HTMLElement): boolean {
  limpiarErrores(form, general);
  const sueltos: string[] = [];
  let primero: HTMLElement | null = null;

  for (const [campo, mensajes] of Object.entries(errores)) {
    const destino = form.querySelector<HTMLElement>(`#error-${CSS.escape(campo)}`);
    const control = form.elements.namedItem(campo);
    if (!destino || !control) {
      sueltos.push(...mensajes);
      continue;
    }
    destino.textContent = mensajes.join(' ');
    destino.hidden = false;
    const controles = control instanceof RadioNodeList ? [...control] : [control];
    for (const c of controles) (c as HTMLElement).setAttribute('aria-invalid', 'true');
    primero ??= controles[0] as HTMLElement;
  }

  general.textContent = sueltos.join(' ');
  if (primero) primero.focus();
  else if (sueltos.length) general.scrollIntoView({ block: 'nearest' });
  return Object.keys(errores).length > 0;
}

export function limpiarErrores(form: HTMLFormElement, general: HTMLElement): void {
  form.querySelectorAll<HTMLElement>('.error-campo').forEach((p) => {
    p.textContent = '';
    p.hidden = true;
  });
  form.querySelectorAll('[aria-invalid]').forEach((c) => c.removeAttribute('aria-invalid'));
  general.textContent = '';
}

/** Botón de envío en estado "guardando" (desactivado y con aria-busy). */
export function ocupado(boton: HTMLButtonElement, si: boolean, textoOcupado = 'Guardando…'): void {
  boton.dataset.texto ??= boton.textContent ?? '';
  boton.disabled = si;
  boton.setAttribute('aria-busy', String(si));
  boton.textContent = si ? textoOcupado : boton.dataset.texto;
}

// ─── Confirmación ─────────────────────────────────────────────────────────────

interface OpcionesConfirmar {
  titulo: string;
  mensaje: string;
  aceptar: string;
  peligro?: boolean;
}

/**
 * Pide confirmación con un <dialog> modal (accesible: atrapa el foco y se
 * cierra con Escape). Resuelve true solo si se pulsa el botón de aceptar.
 */
export function confirmar({ titulo, mensaje, aceptar, peligro = false }: OpcionesConfirmar): Promise<boolean> {
  return new Promise((resolver) => {
    const btnCancelar = el('button', { class: 'btn', text: 'Cancelar', attrs: { type: 'submit', value: 'no' } });
    const btnAceptar = el('button', {
      class: `btn ${peligro ? 'btn-peligro' : 'btn-primario'}`,
      text: aceptar,
      attrs: { type: 'submit', value: 'si' },
    });
    const dialogo = el(
      'dialog',
      { class: 'dialogo', attrs: { 'aria-labelledby': 'dialogo-titulo', 'aria-describedby': 'dialogo-mensaje' } },
      el(
        'form',
        { attrs: { method: 'dialog' } },
        el('h2', { class: 'dialogo-titulo', text: titulo, attrs: { id: 'dialogo-titulo' } }),
        el('p', { text: mensaje, attrs: { id: 'dialogo-mensaje' } }),
        el('div', { class: 'dialogo-acciones' }, btnCancelar, btnAceptar),
      ),
    );
    dialogo.addEventListener('close', () => {
      resolver(dialogo.returnValue === 'si');
      dialogo.remove();
    });
    document.body.append(dialogo);
    dialogo.showModal();
    btnCancelar.focus(); // en acciones destructivas, el foco empieza en la opción segura
  });
}

// ─── Aviso flotante (toast) ───────────────────────────────────────────────────

let temporizadorAviso: ReturnType<typeof setTimeout> | undefined;

/** Mensaje breve abajo de la pantalla ("Paciente archivado"). Lo lee el lector de pantalla. */
export function avisar(texto: string): void {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = el('div', { class: 'toast', attrs: { id: 'toast', role: 'status', 'aria-live': 'polite' } });
    document.body.append(toast);
  }
  toast.textContent = texto;
  toast.classList.add('visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => toast?.classList.remove('visible'), 3500);
}

/**
 * Muestra un aviso pendiente pasado por la URL (?aviso=guardado tras redirigir)
 * y lo quita de la barra de direcciones para que no se repita al recargar.
 */
export function avisoDeUrl(mensajes: Record<string, string>): void {
  const url = new URL(location.href);
  const clave = url.searchParams.get('aviso');
  if (!clave) return;
  if (mensajes[clave]) avisar(mensajes[clave]);
  url.searchParams.delete('aviso');
  history.replaceState(history.state, '', url.pathname + url.search);
}
