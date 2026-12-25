/**
 * pacientes.ts — Tipos, llamadas a la API y reglas de pacientes y valoraciones.
 *
 * Aquí no hay DOM: solo datos y funciones puras, para poder probarlas con Vitest.
 * Las validaciones repiten las del backend para avisar ANTES de enviar; el
 * backend sigue siendo quien decide (si responde 400, se pintan sus mensajes).
 */
import { apiPrivada, type ErroresCampos, type Pagina } from './api';

// ─── Tipos (tal como los devuelve la API) ─────────────────────────────────────

export type TipoDocumento = 'CC' | 'TI' | 'CE' | 'PA' | 'RC';
export type Sexo = 'F' | 'M';
/** Filtro del listado: activos, archivados (inactivos) o todos. */
export type FiltroActivo = 'true' | 'false' | 'todos';

export interface Paciente {
  id: number;
  nombres: string;
  apellidos: string;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  fecha_nacimiento: string; // 'AAAA-MM-DD'
  edad: number | null; // solo lectura, la calcula el backend
  sexo: Sexo;
  telefono: string;
  email: string;
  notas: string;
  consentimiento_datos: boolean;
  fecha_consentimiento: string | null; // solo lectura
  activo: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface Valoracion {
  id: number;
  paciente: number;
  fecha: string; // 'AAAA-MM-DD'
  // Los decimales llegan como TEXTO ("70.50"): se convierten con aNumero()
  peso_kg: string | null;
  talla_cm: string | null;
  circunferencia_cintura_cm: string | null;
  imc: string | null; // solo lectura; null si falta peso o talla
  notas: string;
  creado_en: string;
}

/** Lo que el formulario de paciente envía (lo de solo lectura no se manda). */
export interface DatosPaciente {
  nombres: string;
  apellidos: string;
  tipo_documento: string;
  numero_documento: string;
  fecha_nacimiento: string;
  sexo: string;
  telefono: string;
  email: string;
  notas: string;
  consentimiento_datos?: boolean;
}

/** Lo que el formulario de valoración envía. Medidas vacías → null. */
export interface DatosValoracion {
  fecha: string;
  peso_kg: string | null;
  talla_cm: string | null;
  circunferencia_cintura_cm: string | null;
  notas: string;
}

// ─── Catálogos ─────────────────────────────────────────────────────────────────

export const TIPOS_DOCUMENTO: Record<TipoDocumento, string> = {
  CC: 'Cédula de ciudadanía',
  TI: 'Tarjeta de identidad',
  CE: 'Cédula de extranjería',
  PA: 'Pasaporte',
  RC: 'Registro civil',
};

/** Documentos que solo admiten dígitos (los demás, letras y números). */
export const DOCUMENTOS_NUMERICOS: ReadonlySet<string> = new Set(['CC', 'TI', 'RC']);

export const SEXOS: Record<Sexo, string> = { F: 'Femenino', M: 'Masculino' };

/** Rangos válidos de las medidas (los mismos que el backend). */
export const RANGOS = {
  peso_kg: { min: 0.5, max: 400, unidad: 'kg', nombre: 'El peso' },
  talla_cm: { min: 30, max: 250, unidad: 'cm', nombre: 'La talla' },
  circunferencia_cintura_cm: { min: 20, max: 250, unidad: 'cm', nombre: 'La cintura' },
} as const;

export type CampoMedida = keyof typeof RANGOS;

// ─── API ───────────────────────────────────────────────────────────────────────

export interface FiltrosPacientes {
  q?: string;
  activo?: FiltroActivo;
  page?: number;
}

export function listarPacientes({ q = '', activo = 'true', page = 1 }: FiltrosPacientes = {}): Promise<Pagina<Paciente>> {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  params.set('activo', activo);
  if (page > 1) params.set('page', String(page));
  return apiPrivada<Pagina<Paciente>>(`pacientes/?${params}`);
}

export const obtenerPaciente = (id: number) => apiPrivada<Paciente>(`pacientes/${id}/`);

export const crearPaciente = (datos: DatosPaciente) =>
  apiPrivada<Paciente>('pacientes/', { metodo: 'POST', cuerpo: datos });

export const actualizarPaciente = (id: number, datos: Partial<DatosPaciente>) =>
  apiPrivada<Paciente>(`pacientes/${id}/`, { metodo: 'PATCH', cuerpo: datos });

/** DELETE no borra: archiva (activo=false). Los datos y valoraciones se conservan. */
export const archivarPaciente = (id: number) => apiPrivada<null>(`pacientes/${id}/`, { metodo: 'DELETE' });

export const reactivarPaciente = (id: number) =>
  apiPrivada<Paciente>(`pacientes/${id}/`, { metodo: 'PATCH', cuerpo: { activo: true } });

/** Máximo de páginas a recorrer: un tope de seguridad contra bucles. */
const MAX_PAGINAS = 50;

/**
 * Todas las valoraciones de un paciente (recorre las páginas de 20).
 * Se piden todas porque la evolución del IMC necesita la historia completa.
 */
export async function listarValoraciones(idPaciente: number): Promise<Valoracion[]> {
  const todas: Valoracion[] = [];
  for (let page = 1; page <= MAX_PAGINAS; page++) {
    const sufijo = page > 1 ? `?page=${page}` : '';
    const pagina = await apiPrivada<Pagina<Valoracion>>(`pacientes/${idPaciente}/valoraciones/${sufijo}`);
    todas.push(...pagina.results);
    if (!pagina.next) break;
  }
  return todas;
}

export const crearValoracion = (idPaciente: number, datos: DatosValoracion) =>
  apiPrivada<Valoracion>(`pacientes/${idPaciente}/valoraciones/`, { metodo: 'POST', cuerpo: datos });

export const actualizarValoracion = (id: number, datos: DatosValoracion) =>
  apiPrivada<Valoracion>(`valoraciones/${id}/`, { metodo: 'PATCH', cuerpo: datos });

export const eliminarValoracion = (id: number) => apiPrivada<null>(`valoraciones/${id}/`, { metodo: 'DELETE' });

// ─── Utilidades ────────────────────────────────────────────────────────────────

/** `?id=12` → 12. Cualquier otra cosa (vacío, "abc", "-1", "1.5") → null. */
export function idDeUrl(search: string): number | null {
  const valor = new URLSearchParams(search).get('id') ?? '';
  return /^[1-9]\d{0,9}$/.test(valor) ? Number(valor) : null;
}

/**
 * El 400 por documento duplicado de un paciente ARCHIVADO trae su id en
 * `paciente_inactivo` (DRF lo manda como lista de textos: ["12"]). Es un dato,
 * no un mensaje: se saca de los errores para no pintarlo en el formulario.
 */
export function separarPacienteInactivo(errores: ErroresCampos): { idInactivo: number | null; campos: ErroresCampos } {
  const { paciente_inactivo: valor, ...campos } = errores;
  const texto = valor?.[0] ?? '';
  return { idInactivo: /^[1-9]\d{0,9}$/.test(texto) ? Number(texto) : null, campos };
}

export const nombreCompleto =(p: Pick<Paciente, 'nombres' | 'apellidos'>) => `${p.nombres} ${p.apellidos}`.trim();

/** Igual que el backend: '1.234.567-8 ' → '12345678'. */
export function normalizarDocumento(valor: string): string {
  return valor.replace(/[\s.-]/g, '').toUpperCase();
}

/** Decimal de la API ("70.50") → 70.5. Vacío o inválido → null. */
export function aNumero(valor: string | number | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

/** 70.5 → "70,5" (formato colombiano). */
export function formatoNumero(n: number | null, decimales = 1): string {
  if (n === null) return '—';
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: decimales }).format(n);
}

/** Fecha de hoy en la zona del navegador, como 'AAAA-MM-DD' (lo que usa <input type="date">). */
export function hoyISO(ahora = new Date()): string {
  const m = String(ahora.getMonth() + 1).padStart(2, '0');
  const d = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${m}-${d}`;
}

/**
 * 'AAAA-MM-DD' → "12 mar 2026". Se construye la fecha con sus partes: con
 * new Date('2026-03-12') el navegador la toma como UTC y en Colombia saldría el día 11.
 */
export function formatoFecha(iso: string | null): string {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!a || !m || !d) return iso;
  return new Date(a, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Fecha y hora (p. ej. fecha_consentimiento) en formato local. */
export function formatoFechaHora(iso: string | null): string {
  if (!iso) return '—';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return fecha.toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Años cumplidos en `fecha` por alguien nacido en `nacimiento` (ambas 'AAAA-MM-DD'). */
export function edadEn(nacimiento: string, fecha: string): number {
  const [an, mn, dn] = nacimiento.split('-').map(Number);
  const [af, mf, df] = fecha.split('-').map(Number);
  const noHaCumplido = mf < mn || (mf === mn && df < dn);
  return af - an - (noHaCumplido ? 1 : 0);
}

export const esMenor = (edad: number | null) => edad !== null && edad < 18;

/** Clasificación OMS del IMC en ADULTOS. En menores no aplica (se usan percentiles). */
export function categoriaImc(imc: number): string {
  if (imc < 18.5) return 'Bajo peso';
  if (imc < 25) return 'Normal';
  if (imc < 30) return 'Sobrepeso';
  return 'Obesidad';
}

export interface PuntoImc {
  id: number;
  fecha: string;
  imc: number;
  /** Diferencia con la valoración ANTERIOR que tenía IMC; null si es la primera. */
  cambio: number | null;
}

/** Valoraciones con IMC en orden cronológico (de la más antigua a la más reciente), con su cambio. */
export function evolucionImc(valoraciones: Valoracion[]): PuntoImc[] {
  const ordenadas = valoraciones
    .map((v) => ({ id: v.id, fecha: v.fecha, imc: aNumero(v.imc) }))
    .filter((v): v is { id: number; fecha: string; imc: number } => v.imc !== null)
    .sort((a, b) => (a.fecha === b.fecha ? a.id - b.id : a.fecha < b.fecha ? -1 : 1));
  return ordenadas.map((v, i) => ({
    ...v,
    cambio: i === 0 ? null : Math.round((v.imc - ordenadas[i - 1].imc) * 100) / 100,
  }));
}

// ─── Validación en el navegador (la misma regla que el backend) ───────────────

function agregar(errores: ErroresCampos, campo: string, mensaje: string): void {
  (errores[campo] ??= []).push(mensaje);
}

const TELEFONO = /^\+?[\d\s\-()]{7,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Valida el formulario de paciente. Devuelve { campo: [mensajes] } (vacío = válido).
 * `creando`: el consentimiento solo es obligatorio al crear (luego no se puede retirar).
 */
export function validarPaciente(d: DatosPaciente, { creando, hoy = hoyISO() }: { creando: boolean; hoy?: string }): ErroresCampos {
  const e: ErroresCampos = {};

  if (!d.nombres.trim()) agregar(e, 'nombres', 'Escribe los nombres.');
  else if (d.nombres.trim().length > 100) agregar(e, 'nombres', 'Máximo 100 caracteres.');
  if (!d.apellidos.trim()) agregar(e, 'apellidos', 'Escribe los apellidos.');
  else if (d.apellidos.trim().length > 100) agregar(e, 'apellidos', 'Máximo 100 caracteres.');

  if (!(d.tipo_documento in TIPOS_DOCUMENTO)) agregar(e, 'tipo_documento', 'Elige el tipo de documento.');
  const numero = normalizarDocumento(d.numero_documento);
  if (!numero) agregar(e, 'numero_documento', 'Escribe el número de documento.');
  else if (DOCUMENTOS_NUMERICOS.has(d.tipo_documento) && !/^\d+$/.test(numero))
    agregar(e, 'numero_documento', `Para ${d.tipo_documento} solo se permiten dígitos.`);
  else if (!/^[A-Z0-9]+$/.test(numero)) agregar(e, 'numero_documento', 'Solo letras y números.');
  else if (numero.length < 3 || numero.length > 20) agregar(e, 'numero_documento', 'Debe tener entre 3 y 20 caracteres.');

  if (!d.fecha_nacimiento) agregar(e, 'fecha_nacimiento', 'Indica la fecha de nacimiento.');
  else if (d.fecha_nacimiento > hoy) agregar(e, 'fecha_nacimiento', 'No puede ser una fecha futura.');
  else if (d.fecha_nacimiento < '1900-01-01') agregar(e, 'fecha_nacimiento', 'Fecha de nacimiento no válida.');

  if (!(d.sexo in SEXOS)) agregar(e, 'sexo', 'Indica el sexo biológico.');

  if (d.telefono.trim() && !TELEFONO.test(d.telefono.trim())) agregar(e, 'telefono', 'Teléfono inválido.');
  if (d.email.trim() && !EMAIL.test(d.email.trim())) agregar(e, 'email', 'Correo electrónico inválido.');

  if (creando && !d.consentimiento_datos)
    agregar(e, 'consentimiento_datos', 'Es obligatorio: el paciente debe autorizar el tratamiento de sus datos (Ley 1581 de 2012).');

  return e;
}

/** Valida el formulario de valoración contra la fecha de nacimiento del paciente. */
export function validarValoracion(
  d: DatosValoracion,
  { fechaNacimiento, hoy = hoyISO() }: { fechaNacimiento: string; hoy?: string },
): ErroresCampos {
  const e: ErroresCampos = {};

  if (!d.fecha) agregar(e, 'fecha', 'Indica la fecha de la valoración.');
  else if (d.fecha > hoy) agregar(e, 'fecha', 'No puede ser una fecha futura.');
  else if (d.fecha < fechaNacimiento) agregar(e, 'fecha', 'No puede ser anterior al nacimiento del paciente.');

  for (const campo of Object.keys(RANGOS) as CampoMedida[]) {
    const valor = d[campo];
    if (valor === null) continue;
    const n = aNumero(valor);
    const { min, max, unidad, nombre } = RANGOS[campo];
    if (n === null) agregar(e, campo, 'Escribe un número.');
    else if (n < min || n > max)
      agregar(e, campo, `${nombre} debe estar entre ${formatoNumero(min)} y ${formatoNumero(max)} ${unidad}.`);
  }

  return e;
}
