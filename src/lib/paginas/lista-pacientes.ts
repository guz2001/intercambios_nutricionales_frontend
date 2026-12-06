/**
 * Lógica de /pacientes: tabla paginada, búsqueda, filtro activos/archivados/todos,
 * archivar (con confirmación) y reactivar.
 *
 * Los filtros viven en la URL (?q=ana&activo=false&page=2): recargar o volver
 * atrás deja la lista igual, y se puede compartir el enlace entre pestañas.
 */
import { ApiError } from '../api';
import {
  archivarPaciente,
  listarPacientes,
  nombreCompleto,
  reactivarPaciente,
  type FiltroActivo,
  type Paciente,
} from '../pacientes';
import { $, avisar, confirmar, el, esSesionExpirada, mensajeDeError, pintarEstado } from '../ui';

const TAMANO_PAGINA = 20;
const FILTROS: FiltroActivo[] = ['true', 'false', 'todos'];

interface Estado {
  q: string;
  activo: FiltroActivo;
  page: number;
}

function leerEstado(): Estado {
  const p = new URLSearchParams(location.search);
  const activo = p.get('activo') as FiltroActivo;
  const page = Number(p.get('page'));
  return {
    q: p.get('q') ?? '',
    activo: FILTROS.includes(activo) ? activo : 'true',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

function escribirEstado({ q, activo, page }: Estado): void {
  const p = new URLSearchParams();
  if (q.trim()) p.set('q', q.trim());
  if (activo !== 'true') p.set('activo', activo);
  if (page > 1) p.set('page', String(page));
  const query = p.toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
}

export function montarListaPacientes(): void {
  const estado = leerEstado();
  const input = $<HTMLInputElement>('q');
  const chips = [...document.querySelectorAll<HTMLButtonElement>('#filtro-activo .chip')];
  const contenido = $('contenido');
  const resumen = $('resumen');
  const paginacion = $('paginacion');
  const btnAnterior = $<HTMLButtonElement>('pag-anterior');
  const btnSiguiente = $<HTMLButtonElement>('pag-siguiente');
  const info = $('pag-info');

  input.value = estado.q;
  const pintarChips = () => chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.activo === estado.activo)));
  pintarChips();

  // Cada carga lleva un número: si llega tarde una respuesta vieja (el usuario
  // siguió escribiendo), se descarta y no pisa la más reciente.
  let peticion = 0;

  async function cargar(): Promise<void> {
    const mia = ++peticion;
    escribirEstado(estado);
    pintarEstado(contenido, 'cargando', 'Cargando pacientes…');
    resumen.textContent = '';
    paginacion.hidden = true;

    try {
      const pagina = await listarPacientes(estado);
      if (mia !== peticion) return;
      pintarTabla(pagina.results);
      pintarResumen(pagina.count);
      pintarPaginacion(pagina.count, Boolean(pagina.previous), Boolean(pagina.next));
    } catch (e) {
      if (mia !== peticion || esSesionExpirada(e)) return;
      // Página que ya no existe (p. ej. se archivó el último de la página 3): volver a la 1
      if (e instanceof ApiError && e.status === 404 && estado.page > 1) {
        estado.page = 1;
        return cargar();
      }
      pintarEstado(contenido, 'error', mensajeDeError(e), { texto: 'Reintentar', alHacer: cargar });
    }
  }

  function pintarResumen(total: number): void {
    const que = { true: 'activo', false: 'archivado', todos: '' }[estado.activo];
    const plural = total === 1 ? '' : 's';
    const palabra = que ? ` ${que}${plural}` : '';
    resumen.textContent = `${total} paciente${plural}${palabra}${estado.q.trim() ? ` para «${estado.q.trim()}»` : ''}`;
  }

  function pintarPaginacion(total: number, hayAnterior: boolean, haySiguiente: boolean): void {
    const paginas = Math.max(1, Math.ceil(total / TAMANO_PAGINA));
    paginacion.hidden = paginas <= 1;
    info.textContent = `Página ${estado.page} de ${paginas}`;
    btnAnterior.disabled = !hayAnterior;
    btnSiguiente.disabled = !haySiguiente;
  }

  function pintarTabla(pacientes: Paciente[]): void {
    if (!pacientes.length) {
      if (estado.q.trim()) {
        pintarEstado(contenido, 'vacio', `No hay pacientes que coincidan con «${estado.q.trim()}».`);
      } else if (estado.activo === 'false') {
        pintarEstado(contenido, 'vacio', 'No tienes pacientes archivados.');
      } else {
        pintarEstado(contenido, 'vacio', 'Aún no tienes pacientes registrados.', {
          texto: '+ Registrar el primero',
          href: '/pacientes/nuevo',
        });
      }
      return;
    }

    const filas = pacientes.map((p) => {
      const nombre = nombreCompleto(p);
      const accion = p.activo
        ? el('button', {
            class: 'btn btn-chico btn-acento',
            text: 'Archivar',
            attrs: { type: 'button', 'aria-label': `Archivar a ${nombre}` },
            on: { click: (e) => archivar(p, e.currentTarget as HTMLButtonElement) },
          })
        : el('button', {
            class: 'btn btn-chico btn-verde',
            text: 'Reactivar',
            attrs: { type: 'button', 'aria-label': `Reactivar a ${nombre}` },
            on: { click: (e) => reactivar(p, e.currentTarget as HTMLButtonElement) },
          });

      return el(
        'tr',
        { class: p.activo ? '' : 'fila-archivada' },
        el(
          'td',
          {},
          el('a', { class: 'enlace-paciente', text: nombre, attrs: { href: `/pacientes/ver?id=${p.id}` } }),
          p.activo ? null : el('span', { class: 'etiqueta-estado', text: 'Archivado' }),
          el('span', { class: 'celda-sub', text: `${p.tipo_documento} ${p.numero_documento}` }),
        ),
        el('td', { class: 'num' }, p.edad === null ? '—' : `${p.edad} años`),
        el(
          'td',
          { class: 'acciones-fila' },
          el('a', { class: 'btn btn-chico', text: 'Editar', attrs: { href: `/pacientes/editar?id=${p.id}`, 'aria-label': `Editar a ${nombre}` } }),
          accion,
        ),
      );
    });

    contenido.replaceChildren(
      el(
        'div',
        { class: 'tabla-envoltorio' },
        el(
          'table',
          { class: 'tabla' },
          el('caption', { class: 'sr-only', text: 'Pacientes' }),
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { text: 'Paciente', attrs: { scope: 'col' } }),
              el('th', { class: 'num', text: 'Edad', attrs: { scope: 'col' } }),
              el('th', { attrs: { scope: 'col' } }, el('span', { class: 'sr-only', text: 'Acciones' })),
            ),
          ),
          el('tbody', {}, ...filas),
        ),
      ),
    );
    contenido.setAttribute('aria-busy', 'false');
  }

  async function archivar(p: Paciente, boton: HTMLButtonElement): Promise<void> {
    const nombre = nombreCompleto(p);
    const ok = await confirmar({
      titulo: `¿Archivar a ${nombre}?`,
      mensaje: 'Dejará de aparecer en la lista de activos. Sus datos y valoraciones se conservan y puedes reactivarlo cuando quieras.',
      aceptar: 'Archivar',
      peligro: true,
    });
    if (!ok) return;
    boton.disabled = true;
    try {
      await archivarPaciente(p.id);
      avisar(`${nombre} quedó archivado.`);
      await cargar();
    } catch (e) {
      if (esSesionExpirada(e)) return;
      boton.disabled = false;
      avisar(mensajeDeError(e));
    }
  }

  async function reactivar(p: Paciente, boton: HTMLButtonElement): Promise<void> {
    boton.disabled = true;
    try {
      await reactivarPaciente(p.id);
      avisar(`${nombreCompleto(p)} está activo de nuevo.`);
      await cargar();
    } catch (e) {
      if (esSesionExpirada(e)) return;
      boton.disabled = false;
      avisar(mensajeDeError(e));
    }
  }

  // ─── Eventos ───
  let espera: ReturnType<typeof setTimeout> | undefined;
  input.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      estado.q = input.value;
      estado.page = 1;
      cargar();
    }, 350); // espera a que deje de escribir: una petición por búsqueda, no por tecla
  });
  $<HTMLFormElement>('form-buscar').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(espera);
    estado.q = input.value;
    estado.page = 1;
    cargar();
  });
  chips.forEach((c) =>
    c.addEventListener('click', () => {
      estado.activo = c.dataset.activo as FiltroActivo;
      estado.page = 1;
      pintarChips();
      cargar();
    }),
  );
  btnAnterior.addEventListener('click', () => {
    estado.page = Math.max(1, estado.page - 1);
    cargar().then(() => contenido.scrollIntoView({ block: 'start' }));
  });
  btnSiguiente.addEventListener('click', () => {
    estado.page += 1;
    cargar().then(() => contenido.scrollIntoView({ block: 'start' }));
  });

  cargar();
}
