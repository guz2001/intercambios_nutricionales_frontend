/**
 * Lógica del formulario de paciente (crear y editar).
 *  - Valida en el navegador con las mismas reglas que el backend.
 *  - Si el backend responde 400, pinta sus mensajes junto a cada campo.
 *  - Documento duplicado de un paciente ARCHIVADO → ofrece "Reactivar".
 *  - El consentimiento es obligatorio al crear y no se puede retirar al editar.
 */
import { ApiError } from '../api';
import {
  DOCUMENTOS_NUMERICOS,
  actualizarPaciente,
  crearPaciente,
  formatoFechaHora,
  hoyISO,
  idDeUrl,
  listarPacientes,
  nombreCompleto,
  normalizarDocumento,
  obtenerPaciente,
  reactivarPaciente,
  separarPacienteInactivo,
  validarPaciente,
  type DatosPaciente,
  type Paciente,
} from '../pacientes';
import { $, esNoEncontrado, esSesionExpirada, limpiarErrores, mensajeDeError, ocupado, pintarErrores, pintarEstado } from '../ui';

export function montarFormularioPaciente(): void {
  const pagina = $('pagina-formulario');
  const creando = pagina.dataset.modo === 'crear';
  const form = $<HTMLFormElement>('form-paciente');
  const general = $('error-general');
  const estado = $('estado-formulario');
  const btnGuardar = $<HTMLButtonElement>('btn-guardar');
  const consentimiento = $<HTMLInputElement>('consentimiento_datos');
  const fechaNacimiento = $<HTMLInputElement>('fecha_nacimiento');
  const tipo = $<HTMLSelectElement>('tipo_documento');
  const numero = $<HTMLInputElement>('numero_documento');
  const duplicado = $('duplicado');
  const id = creando ? null : idDeUrl(location.search);

  fechaNacimiento.max = hoyISO(); // el selector de fecha no deja elegir días futuros

  // CC, TI y RC solo llevan dígitos: en el móvil sale el teclado numérico
  const ajustarTeclado = () => (numero.inputMode = DOCUMENTOS_NUMERICOS.has(tipo.value) ? 'numeric' : 'text');
  tipo.addEventListener('change', ajustarTeclado);
  ajustarTeclado();

  if (!creando) {
    if (id === null) return noEncontrado();
    const volver = `/pacientes/ver?id=${id}`;
    $<HTMLAnchorElement>('enlace-volver').href = volver;
    $<HTMLAnchorElement>('btn-cancelar').href = volver;
    cargarPaciente(id);
  }

  function noEncontrado(): void {
    form.hidden = true;
    estado.hidden = false;
    pintarEstado(estado, 'error', 'Paciente no encontrado.', { texto: 'Ir a la lista de pacientes', href: '/pacientes' });
  }

  async function cargarPaciente(idPaciente: number): Promise<void> {
    estado.hidden = false;
    pintarEstado(estado, 'cargando', 'Cargando datos del paciente…');
    try {
      rellenar(await obtenerPaciente(idPaciente));
      estado.hidden = true;
      form.hidden = false;
    } catch (e) {
      if (esSesionExpirada(e)) return;
      if (esNoEncontrado(e)) return noEncontrado();
      pintarEstado(estado, 'error', mensajeDeError(e), { texto: 'Reintentar', alHacer: () => cargarPaciente(idPaciente) });
    }
  }

  function campo(nombre: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
    return form.elements.namedItem(nombre) as HTMLInputElement;
  }

  function rellenar(p: Paciente): void {
    for (const nombre of ['nombres', 'apellidos', 'tipo_documento', 'numero_documento', 'fecha_nacimiento', 'telefono', 'email', 'notas'] as const) {
      campo(nombre).value = p[nombre] ?? '';
    }
    const sexo = form.querySelector<HTMLInputElement>(`input[name="sexo"][value="${p.sexo}"]`);
    if (sexo) sexo.checked = true;
    ajustarTeclado();

    // El consentimiento ya dado no se puede retirar desde aquí (para dejar de tratar los datos, se archiva)
    consentimiento.checked = p.consentimiento_datos;
    consentimiento.disabled = p.consentimiento_datos;
    const fecha = $('consentimiento-fecha');
    fecha.textContent = p.fecha_consentimiento
      ? `Autorizado el ${formatoFechaHora(p.fecha_consentimiento)}. No se puede retirar aquí: para dejar de tratar sus datos, archiva al paciente.`
      : '';
    fecha.hidden = !p.fecha_consentimiento;
  }

  function leer(): DatosPaciente {
    const valor = (n: string) => String(campo(n).value ?? '').trim();
    const sexo = form.querySelector<HTMLInputElement>('input[name="sexo"]:checked')?.value ?? '';
    const datos: DatosPaciente = {
      nombres: valor('nombres'),
      apellidos: valor('apellidos'),
      tipo_documento: valor('tipo_documento'),
      numero_documento: normalizarDocumento(valor('numero_documento')),
      fecha_nacimiento: valor('fecha_nacimiento'),
      sexo,
      telefono: valor('telefono'),
      email: valor('email'),
      notas: valor('notas'),
    };
    // Al editar no se envía: ya es true y la API no deja ponerlo en false
    if (creando) datos.consentimiento_datos = consentimiento.checked;
    return datos;
  }

  /**
   * Tras un 400 por documento duplicado, averigua si el otro paciente está
   * ARCHIVADO y, si lo está, ofrece reactivarlo en lugar de registrar uno nuevo.
   *  - Backend actual: manda su id en `paciente_inactivo`.
   *  - Backend anterior (sin ese campo): se busca con ?q=<documento>&activo=false.
   */
  async function ofrecerReactivar(datos: DatosPaciente, idInactivo: number | null): Promise<void> {
    try {
      let archivado: Paciente | undefined;
      if (idInactivo !== null) {
        archivado = await obtenerPaciente(idInactivo);
      } else {
        const { results } = await listarPacientes({ q: datos.numero_documento, activo: 'false' });
        archivado = results.find(
          (p) => p.tipo_documento === datos.tipo_documento && p.numero_documento === datos.numero_documento && p.id !== id,
        );
      }
      if (!archivado || archivado.activo) return;
      const encontrado = archivado;
      const error = $('error-numero_documento');
      error.textContent = 'Ya tienes un paciente archivado con este documento.';
      error.hidden = false;
      $('duplicado-texto').textContent =
        `${nombreCompleto(archivado)} (${archivado.tipo_documento} ${archivado.numero_documento}) está archivado. ` +
        'Puedes reactivarlo y seguir con su historia en lugar de registrarlo de nuevo.';
      duplicado.hidden = false;
      $<HTMLButtonElement>('btn-reactivar-duplicado').onclick = async (ev) => {
        const boton = ev.currentTarget as HTMLButtonElement;
        ocupado(boton, true, 'Reactivando…');
        try {
          await reactivarPaciente(encontrado.id);
          location.assign(`/pacientes/ver?id=${encontrado.id}&aviso=reactivado`);
        } catch (e) {
          if (esSesionExpirada(e)) return;
          ocupado(boton, false);
          general.textContent = mensajeDeError(e);
        }
      };
    } catch {
      /* si la búsqueda falla, queda el mensaje del backend: no es grave */
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    duplicado.hidden = true;
    limpiarErrores(form, general);

    const datos = leer();
    const errores = validarPaciente(datos, { creando });
    if (Object.keys(errores).length) {
      pintarErrores(form, errores, general);
      return;
    }

    ocupado(btnGuardar, true);
    try {
      const guardado = creando ? await crearPaciente(datos) : await actualizarPaciente(id as number, datos);
      location.assign(`/pacientes/ver?id=${guardado.id}&aviso=${creando ? 'creado' : 'guardado'}`);
    } catch (err) {
      if (esSesionExpirada(err)) return;
      ocupado(btnGuardar, false);
      if (err instanceof ApiError && err.status === 400) {
        // paciente_inactivo es un dato, no un mensaje: se separa para no pintarlo como error
        const { idInactivo, campos } = separarPacienteInactivo(err.campos);
        pintarErrores(form, campos, general);
        if (!Object.keys(campos).length) general.textContent = err.message;
        if (campos.numero_documento) await ofrecerReactivar(datos, idInactivo);
      } else if (esNoEncontrado(err)) {
        noEncontrado();
      } else {
        general.textContent = mensajeDeError(err);
        general.scrollIntoView({ block: 'nearest' });
      }
    }
  });
}
