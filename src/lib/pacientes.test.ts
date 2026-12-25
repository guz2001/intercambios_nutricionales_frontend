import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _configurarRedireccion, _reiniciarEstado } from './api';
import { marcasEje } from './grafica-imc';
import {
  aNumero,
  archivarPaciente,
  categoriaImc,
  edadEn,
  esMenor,
  evolucionImc,
  formatoFecha,
  hoyISO,
  idDeUrl,
  listarPacientes,
  listarValoraciones,
  normalizarDocumento,
  reactivarPaciente,
  separarPacienteInactivo,
  validarPaciente,
  validarValoracion,
  type DatosPaciente,
  type DatosValoracion,
  type Valoracion,
} from './pacientes';

// Código de las páginas nuevas como texto, para la comprobación de seguridad
const fuentes = import.meta.glob(['./**/*.ts', '!./**/*.test.ts', '../pages/pacientes/*.astro', '../components/*.astro'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// ─── Utilidades ────────────────────────────────────────────────────────────────

describe('utilidades', () => {
  it('idDeUrl solo acepta enteros positivos', () => {
    expect(idDeUrl('?id=12')).toBe(12);
    for (const malo of ['', '?id=', '?id=abc', '?id=-1', '?id=0', '?id=1.5', '?id=12abc', '?id=1e3']) {
      expect(idDeUrl(malo)).toBeNull();
    }
  });

  it('aNumero convierte los decimales que llegan como texto', () => {
    expect(aNumero('70.50')).toBe(70.5);
    expect(aNumero(null)).toBeNull();
    expect(aNumero('')).toBeNull();
    expect(aNumero('abc')).toBeNull();
  });

  it('formatoFecha no corre el día por la zona horaria', () => {
    expect(formatoFecha('2026-03-01')).toMatch(/^1 /);
    expect(formatoFecha('2026-03-01')).toMatch(/2026/);
  });

  it('hoyISO usa la fecha local', () => {
    expect(hoyISO(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('edadEn cuenta los años cumplidos', () => {
    expect(edadEn('2008-06-15', '2026-06-14')).toBe(17);
    expect(edadEn('2008-06-15', '2026-06-15')).toBe(18);
    expect(esMenor(17)).toBe(true);
    expect(esMenor(18)).toBe(false);
    expect(esMenor(null)).toBe(false);
  });

  it('normaliza el documento igual que el backend', () => {
    expect(normalizarDocumento(' 1.234.567-8 ')).toBe('12345678');
    expect(normalizarDocumento('ab 123')).toBe('AB123');
  });

  it('categoriaImc sigue los cortes OMS para adultos', () => {
    expect(categoriaImc(18.49)).toBe('Bajo peso');
    expect(categoriaImc(18.5)).toBe('Normal');
    expect(categoriaImc(24.99)).toBe('Normal');
    expect(categoriaImc(25)).toBe('Sobrepeso');
    expect(categoriaImc(30)).toBe('Obesidad');
  });

  it('las marcas del eje Y son redondas y cubren el rango', () => {
    expect(marcasEje(22.3, 25.8)).toEqual([23, 24, 25]);
    expect(marcasEje(20, 30)).toEqual([20, 25, 30]);
    expect(marcasEje(24.1, 24.6)).toEqual([24.2, 24.4, 24.6]);
  });
});

describe('duplicado de paciente archivado', () => {
  it('saca el id de paciente_inactivo y deja solo los mensajes', () => {
    const { idInactivo, campos } = separarPacienteInactivo({
      numero_documento: ['Ya tienes un paciente archivado (inactivo) con ese documento. Puedes reactivarlo.'],
      paciente_inactivo: ['12'],
    });
    expect(idInactivo).toBe(12);
    expect(campos).toEqual({ numero_documento: ['Ya tienes un paciente archivado (inactivo) con ese documento. Puedes reactivarlo.'] });
  });

  it('sin el campo (backend anterior) o con un valor raro devuelve null', () => {
    expect(separarPacienteInactivo({ numero_documento: ['Ya existe.'] })).toEqual({ idInactivo: null, campos: { numero_documento: ['Ya existe.'] } });
    expect(separarPacienteInactivo({ paciente_inactivo: ['abc'] }).idInactivo).toBeNull();
  });
});

describe('evolución del IMC', () => {
  const v = (id: number, fecha: string, imc: string | null): Valoracion => ({
    id, paciente: 1, fecha, imc, peso_kg: null, talla_cm: null, circunferencia_cintura_cm: null, notas: '', creado_en: '',
  });

  it('ordena de la más antigua a la más reciente, omite las que no tienen IMC y calcula el cambio', () => {
    // La API las devuelve de la más reciente a la más antigua
    const puntos = evolucionImc([v(3, '2026-03-01', '24.10'), v(2, '2026-02-01', null), v(1, '2026-01-01', '24.50')]);
    expect(puntos).toEqual([
      { id: 1, fecha: '2026-01-01', imc: 24.5, cambio: null },
      { id: 3, fecha: '2026-03-01', imc: 24.1, cambio: -0.4 },
    ]);
  });
});

// ─── Validación ────────────────────────────────────────────────────────────────

const HOY = '2026-06-01';

function paciente(cambios: Partial<DatosPaciente> = {}): DatosPaciente {
  return {
    nombres: 'Ana', apellidos: 'Ruiz', tipo_documento: 'CC', numero_documento: '1020304050',
    fecha_nacimiento: '1990-05-10', sexo: 'F', telefono: '', email: '', notas: '', consentimiento_datos: true,
    ...cambios,
  };
}

describe('validarPaciente', () => {
  it('un paciente completo es válido', () => {
    expect(validarPaciente(paciente(), { creando: true, hoy: HOY })).toEqual({});
  });

  it('CC, TI y RC solo admiten dígitos; CE y PA admiten letras', () => {
    for (const tipo of ['CC', 'TI', 'RC']) {
      expect(validarPaciente(paciente({ tipo_documento: tipo, numero_documento: 'AB123' }), { creando: true, hoy: HOY }))
        .toHaveProperty('numero_documento');
    }
    for (const tipo of ['CE', 'PA']) {
      expect(validarPaciente(paciente({ tipo_documento: tipo, numero_documento: 'AB123' }), { creando: true, hoy: HOY })).toEqual({});
    }
    expect(validarPaciente(paciente({ numero_documento: '1.020.304' }), { creando: true, hoy: HOY })).toEqual({}); // se normaliza
  });

  it('rechaza fechas de nacimiento futuras', () => {
    expect(validarPaciente(paciente({ fecha_nacimiento: '2026-06-02' }), { creando: true, hoy: HOY })).toHaveProperty('fecha_nacimiento');
  });

  it('el consentimiento es obligatorio al crear pero no se pide al editar', () => {
    const sin = paciente({ consentimiento_datos: false });
    expect(validarPaciente(sin, { creando: true, hoy: HOY })).toHaveProperty('consentimiento_datos');
    expect(validarPaciente({ ...sin, consentimiento_datos: undefined }, { creando: false, hoy: HOY })).toEqual({});
  });

  it('exige nombres, apellidos, sexo y valida teléfono y correo opcionales', () => {
    const e = validarPaciente(paciente({ nombres: ' ', apellidos: '', sexo: '', telefono: '12', email: 'no-es-correo' }), {
      creando: true,
      hoy: HOY,
    });
    expect(Object.keys(e).sort()).toEqual(['apellidos', 'email', 'nombres', 'sexo', 'telefono']);
  });
});

describe('validarValoracion', () => {
  const base: DatosValoracion = { fecha: '2026-05-01', peso_kg: '70.5', talla_cm: '165', circunferencia_cintura_cm: null, notas: '' };
  const opciones = { fechaNacimiento: '1990-05-10', hoy: HOY };

  it('una valoración normal es válida y las medidas son opcionales', () => {
    expect(validarValoracion(base, opciones)).toEqual({});
    expect(validarValoracion({ ...base, peso_kg: null, talla_cm: null }, opciones)).toEqual({});
  });

  it('no acepta fechas futuras ni anteriores al nacimiento', () => {
    expect(validarValoracion({ ...base, fecha: '2026-06-02' }, opciones)).toHaveProperty('fecha');
    expect(validarValoracion({ ...base, fecha: '1990-05-09' }, opciones)).toHaveProperty('fecha');
    expect(validarValoracion({ ...base, fecha: '1990-05-10' }, opciones)).toEqual({});
  });

  it('aplica los rangos de peso, talla y cintura (con los extremos incluidos)', () => {
    expect(validarValoracion({ ...base, peso_kg: '0.4' }, opciones)).toHaveProperty('peso_kg');
    expect(validarValoracion({ ...base, peso_kg: '0.5', talla_cm: '250' }, opciones)).toEqual({});
    expect(validarValoracion({ ...base, peso_kg: '401' }, opciones)).toHaveProperty('peso_kg');
    expect(validarValoracion({ ...base, talla_cm: '29.9' }, opciones)).toHaveProperty('talla_cm');
    expect(validarValoracion({ ...base, circunferencia_cintura_cm: '19' }, opciones)).toHaveProperty('circunferencia_cintura_cm');
    expect(validarValoracion({ ...base, circunferencia_cintura_cm: 'x' }, opciones)).toHaveProperty('circunferencia_cintura_cm');
  });
});

// ─── Llamadas a la API ─────────────────────────────────────────────────────────

describe('llamadas a la API de pacientes', () => {
  let llamadas: { url: string; metodo: string; cuerpo: unknown }[];

  beforeEach(() => {
    _reiniciarEstado();
    _configurarRedireccion(() => {});
    llamadas = [];
    vi.stubEnv('PUBLIC_API_URL', 'http://api.test/api/');
    const almacen = new Map([['nutri.refresh', 'refresh-1']]);
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => almacen.get(k) ?? null,
      setItem: (k: string, v: string) => void almacen.set(k, v),
      removeItem: (k: string) => void almacen.delete(k),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function simular(responder: (ruta: string) => { status: number; cuerpo?: unknown }) {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const ruta = url.replace('http://api.test/api/', '');
      llamadas.push({ url: ruta, metodo: init.method ?? 'GET', cuerpo: init.body ? JSON.parse(String(init.body)) : undefined });
      if (ruta === 'auth/token/refresh/') return new Response(JSON.stringify({ access: 'cab.e30.firma', refresh: 'r2' }), { status: 200 });
      const { status, cuerpo } = responder(ruta);
      return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status });
    }));
  }

  const sinRefresh = () => llamadas.filter((l) => l.url !== 'auth/token/refresh/');

  it('el listado manda búsqueda, filtro y página como parámetros', async () => {
    simular(() => ({ status: 200, cuerpo: { count: 0, next: null, previous: null, results: [] } }));
    await listarPacientes({ q: ' maría  ', activo: 'todos', page: 3 });
    expect(sinRefresh()[0].url).toBe('pacientes/?q=mar%C3%ADa&activo=todos&page=3');
  });

  it('archivar usa DELETE y reactivar usa PATCH {activo: true}', async () => {
    simular(() => ({ status: 204 }));
    await archivarPaciente(7);
    simular(() => ({ status: 200, cuerpo: { id: 7, activo: true } }));
    await reactivarPaciente(7);
    expect(sinRefresh()).toEqual([
      { url: 'pacientes/7/', metodo: 'DELETE', cuerpo: undefined },
      { url: 'pacientes/7/', metodo: 'PATCH', cuerpo: { activo: true } },
    ]);
  });

  it('listarValoraciones recorre todas las páginas', async () => {
    const pagina = (n: number, hayMas: boolean) => ({
      count: 41,
      next: hayMas ? `http://api.test/api/pacientes/5/valoraciones/?page=${n + 1}` : null,
      previous: null,
      results: [{ id: n }],
    });
    simular((ruta) => {
      const n = Number(new URL(`http://x/${ruta}`).searchParams.get('page') ?? 1);
      return { status: 200, cuerpo: pagina(n, n < 3) };
    });
    const todas = await listarValoraciones(5);
    expect(todas.map((v) => v.id)).toEqual([1, 2, 3]);
    expect(sinRefresh().map((l) => l.url)).toEqual([
      'pacientes/5/valoraciones/',
      'pacientes/5/valoraciones/?page=2',
      'pacientes/5/valoraciones/?page=3',
    ]);
  });
});

// ─── Seguridad ─────────────────────────────────────────────────────────────────

describe('seguridad: los datos se pintan como texto', () => {
  it('las páginas de pacientes no usan innerHTML, outerHTML, insertAdjacentHTML ni set:html', () => {
    const revisados = Object.keys(fuentes);
    expect(revisados.length).toBeGreaterThan(5);
    for (const [archivo, codigo] of Object.entries(fuentes)) {
      // Se ignoran los comentarios, que explican la regla
      const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(sinComentarios, archivo).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|set:html|document\.write/);
    }
  });
});
