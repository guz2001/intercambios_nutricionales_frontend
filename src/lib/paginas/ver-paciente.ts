/**
 * Lógica de /pacientes/ver?id=12: datos del paciente, archivar/reactivar y
 * valoraciones (lista con IMC y su evolución, crear, editar y eliminar).
 */
import { ApiError } from '../api';
import { pintarGraficaImc } from '../grafica-imc';
import {
  SEXOS,
  TIPOS_DOCUMENTO,
  aNumero,
  actualizarValoracion,
  archivarPaciente,
  categoriaImc,
  crearValoracion,
  edadEn,
  eliminarValoracion,
  esMenor,
  evolucionImc,
  formatoFecha,
  formatoFechaHora,
  formatoNumero,
  hoyISO,
  idDeUrl,
  listarValoraciones,
  nombreCompleto,
  obtenerPaciente,
  reactivarPaciente,
  validarValoracion,
  type DatosValoracion,
  type Paciente,
  type Valoracion,
} from '../pacientes';
import {
  $,
  avisar,
  avisoDeUrl,
  confirmar,
  el,
  esNoEncontrado,
  esSesionExpirada,
  limpiarErrores,
  mensajeDeError,
  ocupado,
  pintarErrores,
  pintarEstado,
} from '../ui';

export function montarFichaPaciente(): void {
  const id = idDeUrl(location.search);
  const estado = $('estado-paciente');
  const ficha = $('ficha');
  const lista = $('lista-valoraciones');
  const grafica = $('grafica-imc');
  const tEvolucion = $('t-evolucion');
  const btnNueva = $<HTMLButtonElement>('btn-nueva-valoracion');
  const btnArchivar = $<HTMLButtonElement>('btn-archivar');
  const btnReactivar = $<HTMLButtonElement>('btn-reactivar');
  const form = $<HTMLFormElement>('form-valoracion');
  const errorForm = $('error-valoracion');
  const btnGuardar = $<HTMLButtonElement>('btn-guardar-valoracion');
  const inputFecha = $<HTMLInputElement>('v-fecha');

  let paciente: Paciente | null = null;
  let editando: Valoracion | null = null;

  avisoDeUrl({ creado: 'Paciente registrado.', guardado: 'Cambios guardados.', reactivado: 'Paciente reactivado.' });

  if (id === null) return noEncontrado();
  cargarPaciente(id);

  function noEncontrado(): void {
    ficha.hidden = true;
    pintarEstado(estado, 'error', 'Paciente no encontrado.', { texto: 'Ir a la lista de pacientes', href: '/pacientes' });
  }

  // ─── Paciente ───────────────────────────────────────────────────────────

  async function cargarPaciente(idPaciente: number): Promise<void> {
    pintarEstado(estado, 'cargando', 'Cargando paciente…');
    try {
      paciente = await obtenerPaciente(idPaciente);
      estado.replaceChildren();
      estado.setAttribute('aria-busy', 'false');
      pintarFicha(paciente);
      ficha.hidden = false;
      await cargarValoraciones();
    } catch (e) {
      if (esSesionExpirada(e)) return;
      if (esNoEncontrado(e)) return noEncontrado();
      ficha.hidden = true;
      pintarEstado(estado, 'error', mensajeDeError(e), { texto: 'Reintentar', alHacer: () => cargarPaciente(idPaciente) });
    }
  }

  function pintarFicha(p: Paciente): void {
    $('p-nombre').textContent = nombreCompleto(p);
    $('p-sub').textContent = [`${p.tipo_documento} ${p.numero_documento}`, p.edad === null ? null : `${p.edad} años`]
      .filter(Boolean)
      .join(' · ');
    $<HTMLAnchorElement>('btn-editar').href = `/pacientes/editar?id=${p.id}`;

    btnArchivar.hidden = !p.activo;
    btnReactivar.hidden = p.activo;
    $('aviso-archivado').hidden = p.activo;
    $('aviso-menor').hidden = !esMenor(p.edad);

    btnNueva.disabled = !p.activo;
    $('nota-inactivo').hidden = p.activo;
    if (!p.activo) form.hidden = true;

    const dato = (titulo: string, valor: string, clase = '') =>
      el('div', { class: `dato ${clase}` }, el('dt', { text: titulo }), el('dd', { text: valor || '—' }));

    $('p-datos').replaceChildren(
      dato('Documento', `${TIPOS_DOCUMENTO[p.tipo_documento] ?? p.tipo_documento} ${p.numero_documento}`),
      dato('Fecha de nacimiento', `${formatoFecha(p.fecha_nacimiento)}${p.edad === null ? '' : ` (${p.edad} años)`}`),
      dato('Sexo biológico', SEXOS[p.sexo] ?? p.sexo),
      dato('Teléfono', p.telefono),
      dato('Correo electrónico', p.email),
      dato(
        'Autorización de datos',
        p.consentimiento_datos ? `Autorizado el ${formatoFechaHora(p.fecha_consentimiento)} (Ley 1581 de 2012)` : 'Sin autorización',
      ),
      dato('Notas', p.notas, 'dato-ancho dato-notas'),
    );
  }

  btnArchivar.addEventListener('click', async () => {
    if (!paciente) return;
    const nombre = nombreCompleto(paciente);
    const ok = await confirmar({
      titulo: `¿Archivar a ${nombre}?`,
      mensaje:
        'Dejará de aparecer en la lista de activos y no podrás registrarle valoraciones. Sus datos y valoraciones se conservan y puedes reactivarlo cuando quieras.',
      aceptar: 'Archivar',
      peligro: true,
    });
    if (!ok) return;
    ocupado(btnArchivar, true, 'Archivando…');
    try {
      await archivarPaciente(paciente.id);
      avisar(`${nombre} quedó archivado.`);
      await cargarPaciente(paciente.id);
    } catch (e) {
      if (!esSesionExpirada(e)) avisar(mensajeDeError(e));
    } finally {
      ocupado(btnArchivar, false);
    }
  });

  btnReactivar.addEventListener('click', async () => {
    if (!paciente) return;
    ocupado(btnReactivar, true, 'Reactivando…');
    try {
      await reactivarPaciente(paciente.id);
      avisar(`${nombreCompleto(paciente)} está activo de nuevo.`);
      await cargarPaciente(paciente.id);
    } catch (e) {
      if (!esSesionExpirada(e)) avisar(mensajeDeError(e));
    } finally {
      ocupado(btnReactivar, false);
    }
  });

  // ─── Valoraciones ───────────────────────────────────────────────────────

  async function cargarValoraciones(): Promise<void> {
    if (!paciente) return;
    pintarEstado(lista, 'cargando', 'Cargando valoraciones…');
    grafica.replaceChildren();
    tEvolucion.hidden = true;
    try {
      pintarValoraciones(await listarValoraciones(paciente.id));
    } catch (e) {
      if (esSesionExpirada(e)) return;
      pintarEstado(lista, 'error', mensajeDeError(e), { texto: 'Reintentar', alHacer: cargarValoraciones });
    }
  }

  function pintarValoraciones(valoraciones: Valoracion[]): void {
    const p = paciente as Paciente;
    if (!valoraciones.length) {
      pintarEstado(
        lista,
        'vacio',
        'Aún no hay valoraciones registradas.',
        p.activo ? { texto: '+ Registrar la primera', alHacer: () => abrirFormulario(null) } : undefined,
      );
      return;
    }

    const puntos = evolucionImc(valoraciones);
    const cambioPorId = new Map(puntos.map((pt) => [pt.id, pt.cambio]));
    tEvolucion.hidden = false;
    pintarGraficaImc(grafica, puntos);

    const medida = (valor: string | null, decimales: number) => {
      const n = aNumero(valor);
      return n === null ? '—' : formatoNumero(n, decimales);
    };

    const filas = valoraciones.flatMap((v) => {
      const imc = aNumero(v.imc);
      const adulto = edadEn(p.fecha_nacimiento, v.fecha) >= 18;
      const cambio = cambioPorId.get(v.id) ?? null;
      const fechaTexto = formatoFecha(v.fecha);

      const celdaImc =
        imc === null
          ? el('td', { class: 'num', attrs: { title: 'Falta peso o talla' } }, '—')
          : el(
              'td',
              { class: 'num' },
              el('strong', { text: formatoNumero(imc, 2) }),
              // Clasificación OMS solo en adultos; en menores se usan percentiles
              adulto ? el('span', { class: 'celda-sub', text: categoriaImc(imc) }) : null,
            );

      const celdaCambio =
        cambio === null
          ? el('td', { class: 'num' }, '—')
          : el(
              'td',
              { class: 'num cambio' },
              el('span', { attrs: { 'aria-hidden': 'true' }, text: cambio > 0 ? '▲ ' : cambio < 0 ? '▼ ' : '' }),
              `${cambio > 0 ? '+' : cambio < 0 ? '−' : ''}${formatoNumero(Math.abs(cambio), 2)}`,
            );

      const fila = el(
        'tr',
        {},
        el('th', { attrs: { scope: 'row' }, text: fechaTexto }),
        el('td', { class: 'num' }, medida(v.peso_kg, 2)),
        el('td', { class: 'num' }, medida(v.talla_cm, 2)),
        el('td', { class: 'num' }, medida(v.circunferencia_cintura_cm, 1)),
        celdaImc,
        celdaCambio,
        el(
          'td',
          { class: 'acciones-fila' },
          el('button', {
            class: 'btn btn-chico',
            text: 'Editar',
            attrs: { type: 'button', 'aria-label': `Editar la valoración del ${fechaTexto}` },
            on: { click: () => abrirFormulario(v) },
          }),
          el('button', {
            class: 'btn btn-chico btn-acento',
            text: 'Eliminar',
            attrs: { type: 'button', 'aria-label': `Eliminar la valoración del ${fechaTexto}` },
            on: { click: (e) => eliminar(v, e.currentTarget as HTMLButtonElement) },
          }),
        ),
      );
      const notas = v.notas.trim()
        ? el('tr', { class: 'fila-notas' }, el('td', { attrs: { colspan: 7 } }, el('span', { class: 'celda-sub', text: 'Notas: ' }), v.notas))
        : null;
      return notas ? [fila, notas] : [fila];
    });

    lista.replaceChildren(
      el(
        'div',
        { class: 'tabla-envoltorio' },
        el(
          'table',
          { class: 'tabla tabla-valoraciones' },
          el('caption', { class: 'sr-only', text: `Valoraciones de ${nombreCompleto(p)}, de la más reciente a la más antigua` }),
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              ...['Fecha', 'Peso (kg)', 'Talla (cm)', 'Cintura (cm)', 'IMC', 'Cambio IMC'].map((t, i) =>
                el('th', { class: i ? 'num' : '', text: t, attrs: { scope: 'col' } }),
              ),
              el('th', { attrs: { scope: 'col' } }, el('span', { class: 'sr-only', text: 'Acciones' })),
            ),
          ),
          el('tbody', {}, ...filas),
        ),
      ),
    );
    lista.setAttribute('aria-busy', 'false');
  }

  async function eliminar(v: Valoracion, boton: HTMLButtonElement): Promise<void> {
    const ok = await confirmar({
      titulo: '¿Eliminar esta valoración?',
      mensaje: `Se borrará la valoración del ${formatoFecha(v.fecha)}. Esta acción no se puede deshacer.`,
      aceptar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    boton.disabled = true;
    try {
      await eliminarValoracion(v.id);
      if (editando?.id === v.id) cerrarFormulario();
      avisar('Valoración eliminada.');
      await cargarValoraciones();
    } catch (e) {
      if (esSesionExpirada(e)) return;
      boton.disabled = false;
      avisar(esNoEncontrado(e) ? 'Esa valoración ya no existe.' : mensajeDeError(e));
      if (esNoEncontrado(e)) await cargarValoraciones();
    }
  }

  // ─── Formulario de valoración ───────────────────────────────────────────

  function campo(nombre: string): HTMLInputElement | HTMLTextAreaElement {
    return form.elements.namedItem(nombre) as HTMLInputElement;
  }

  function abrirFormulario(v: Valoracion | null): void {
    const p = paciente as Paciente;
    editando = v;
    limpiarErrores(form, errorForm);
    $('t-form-valoracion').textContent = v ? `Editar valoración del ${formatoFecha(v.fecha)}` : 'Nueva valoración';
    inputFecha.min = p.fecha_nacimiento;
    inputFecha.max = hoyISO();
    inputFecha.value = v?.fecha ?? hoyISO();
    // Los decimales llegan como texto "70.50": Number() los deja como 70.5 en el input
    campo('peso_kg').value = v?.peso_kg == null ? '' : String(aNumero(v.peso_kg));
    campo('talla_cm').value = v?.talla_cm == null ? '' : String(aNumero(v.talla_cm));
    campo('circunferencia_cintura_cm').value = v?.circunferencia_cintura_cm == null ? '' : String(aNumero(v.circunferencia_cintura_cm));
    campo('notas').value = v?.notas ?? '';
    form.hidden = false;
    form.scrollIntoView({ block: 'nearest' });
    inputFecha.focus();
  }

  function cerrarFormulario(): void {
    form.hidden = true;
    editando = null;
    btnNueva.focus();
  }

  function leer(): DatosValoracion {
    const medida = (n: string) => {
      const input = campo(n) as HTMLInputElement;
      // Un número mal escrito deja value='' pero badInput=true: se manda tal cual para que la validación lo avise
      if (input.validity?.badInput) return 'x';
      return input.value.trim() === '' ? null : input.value.trim();
    };
    return {
      fecha: inputFecha.value,
      peso_kg: medida('peso_kg'),
      talla_cm: medida('talla_cm'),
      circunferencia_cintura_cm: medida('circunferencia_cintura_cm'),
      notas: campo('notas').value.trim(),
    };
  }

  btnNueva.addEventListener('click', () => abrirFormulario(null));
  $('btn-cancelar-valoracion').addEventListener('click', cerrarFormulario);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = paciente as Paciente;
    limpiarErrores(form, errorForm);

    const datos = leer();
    const errores = validarValoracion(datos, { fechaNacimiento: p.fecha_nacimiento });
    if (Object.keys(errores).length) {
      pintarErrores(form, errores, errorForm);
      return;
    }

    ocupado(btnGuardar, true);
    try {
      if (editando) await actualizarValoracion(editando.id, datos);
      else await crearValoracion(p.id, datos);
      const eraEdicion = Boolean(editando);
      cerrarFormulario();
      avisar(eraEdicion ? 'Valoración actualizada.' : 'Valoración registrada.');
      await cargarValoraciones();
    } catch (err) {
      if (esSesionExpirada(err)) return;
      if (err instanceof ApiError && err.status === 400) {
        // {paciente: [...]} (paciente inactivo) no tiene campo propio: va al mensaje general
        pintarErrores(form, err.campos, errorForm);
        if (!Object.keys(err.campos).length) errorForm.textContent = err.message;
      } else if (esNoEncontrado(err)) {
        errorForm.textContent = 'Esa valoración ya no existe.';
        await cargarValoraciones();
      } else {
        errorForm.textContent = mensajeDeError(err);
      }
    } finally {
      ocupado(btnGuardar, false);
    }
  });
}
