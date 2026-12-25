/**
 * Backend simulado para la prueba e2e: imita el contrato de nutricio_backend
 * (auth JWT con refresh que rota, pacientes, valoraciones y el catálogo) sin
 * servidor ni base de datos. Cada prueba crea uno nuevo, vacío.
 *
 * El navegador cree que habla con API_SIMULADA; Playwright intercepta esas
 * peticiones (page.route) y responde con `responder()`.
 */
import catalogo from './datos/catalogo.json' with { type: 'json' };

/** URL del API con la que se compila la web para la prueba (dominio .invalid: nunca existe de verdad). */
export const API_SIMULADA = 'https://api.e2e.invalid/api/';

/** Credenciales de la cuenta simulada. */
export const USUARIO = { username: 'nutri', password: 'buena', nombre: 'Nutricionista de Prueba' };
/** Usuario que recibe un 429 (límite de intentos de login). */
export const USUARIO_BLOQUEADO = 'bloqueado';

type Cuerpo = Record<string, any>;
export interface Respuesta {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

// base64url de un JSON con solo ASCII (cabecera y datos del JWT simulado)
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sinTildes = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const decimal = (x: unknown, n: number) => (x === null || x === undefined || x === '' ? null : Number(x).toFixed(n));

function edad(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  const hoy = new Date();
  const mes = hoy.getMonth() + 1;
  return hoy.getFullYear() - a - (mes < m || (mes === m && hoy.getDate() < d) ? 1 : 0);
}

const pagina = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results });

export function crearBackend() {
  let nToken = 0;
  const refreshValidos = new Set<string>();
  const pacientes: Cuerpo[] = [];
  const valoraciones: Cuerpo[] = [];
  let idPaciente = 0;
  let idValoracion = 0;

  const tokens = () => {
    nToken += 1;
    const t = {
      access: `${b64({ alg: 'HS256' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 900, n: nToken })}.firma`,
      refresh: `refresh-${nToken}`,
    };
    refreshValidos.add(t.refresh);
    return t;
  };
  const conEdad = (p: Cuerpo) => ({ ...p, edad: edad(p.fecha_nacimiento) });
  const imc = (v: Cuerpo) => (v.peso_kg && v.talla_cm ? (Number(v.peso_kg) / (Number(v.talla_cm) / 100) ** 2).toFixed(2) : null);

  /** `ruta` es lo que va tras /api/, con su ?query (p. ej. "pacientes/?activo=false"). */
  function responder(ruta: string, metodo: string, cuerpo: Cuerpo, auth: string | undefined): Respuesta {
    const r = (status: number, body: unknown, headers?: Record<string, string>): Respuesta => ({ status, body, headers });
    const url = new URL(`http://x/${ruta}`);
    const partes = url.pathname.split('/').filter(Boolean);

    // ── Catálogo público (sin sesión) ──
    if (partes[0] === 'grupos') return r(200, pagina(catalogo.grupos));
    if (partes[0] === 'alimentos' && partes.length === 1) {
      const q = sinTildes(url.searchParams.get('q') ?? '');
      const grupo = url.searchParams.get('grupo_id');
      const lista = catalogo.alimentos.filter(
        (a) => sinTildes(a.nombre).includes(q) && (!grupo || String(a.grupo.id) === grupo),
      );
      return r(200, pagina(lista));
    }
    if (partes[0] === 'alimentos') {
      const a = catalogo.detalles.find((x) => String(x.id) === partes[1]);
      return a ? r(200, a) : r(404, { detail: 'No encontrado.' });
    }

    // ── Autenticación ──
    if (ruta === 'auth/token/') {
      if (cuerpo.username === USUARIO_BLOQUEADO) {
        return r(429, { detail: 'Demasiados intentos de inicio de sesión. Inténtalo de nuevo en 125 segundos.' }, { 'Retry-After': '125' });
      }
      if (cuerpo.username !== USUARIO.username || cuerpo.password !== USUARIO.password) {
        return r(401, { detail: 'No active account found with the given credentials' });
      }
      return r(200, tokens());
    }
    if (ruta === 'auth/token/refresh/') {
      // Igual que simplejwt con rotación: el refresh usado deja de valer
      if (!refreshValidos.delete(cuerpo.refresh)) return r(401, { detail: 'Token is blacklisted' });
      return r(200, tokens());
    }
    if (ruta === 'auth/logout/') {
      refreshValidos.delete(cuerpo.refresh);
      return r(205, null);
    }
    if (!auth?.startsWith('Bearer ')) return r(401, { detail: 'Las credenciales de autenticación no se proveyeron.' });
    if (ruta === 'auth/me/') return r(200, { id: 1, username: USUARIO.username, nombre: USUARIO.nombre, email: 'nutri@ejemplo.invalid' });

    // ── Pacientes ──
    if (partes[0] === 'pacientes' && partes.length === 1) {
      if (metodo === 'GET') {
        const activo = url.searchParams.get('activo') ?? 'true';
        let lista = pacientes.filter((p) => activo === 'todos' || String(p.activo) === activo);
        for (const palabra of sinTildes(url.searchParams.get('q') ?? '').split(/\s+/).filter(Boolean)) {
          lista = lista.filter((p) => sinTildes(`${p.nombres} ${p.apellidos} ${p.numero_documento}`).includes(palabra));
        }
        return r(200, pagina(lista.map(conEdad)));
      }
      if (!cuerpo.consentimiento_datos) return r(400, { consentimiento_datos: ['Es obligatorio.'] });
      const dup = pacientes.find((p) => p.tipo_documento === cuerpo.tipo_documento && p.numero_documento === cuerpo.numero_documento);
      if (dup) {
        return r(400, dup.activo
          ? { numero_documento: ['Ya tienes un paciente con ese documento.'] }
          : { numero_documento: ['Ya tienes un paciente archivado (inactivo) con ese documento. Puedes reactivarlo.'], paciente_inactivo: [String(dup.id)] });
      }
      const ahora = new Date().toISOString();
      const p = { id: ++idPaciente, ...cuerpo, fecha_consentimiento: ahora, activo: true, creado_en: ahora, actualizado_en: ahora };
      pacientes.push(p);
      return r(201, conEdad(p));
    }
    if (partes[0] === 'pacientes') {
      const p = pacientes.find((x) => x.id === Number(partes[1]));
      if (!p) return r(404, { detail: 'No encontrado.' });
      if (partes[2] === 'valoraciones') {
        if (metodo === 'GET') {
          const lista = valoraciones.filter((v) => v.paciente === p.id).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
          return r(200, pagina(lista));
        }
        if (!p.activo) return r(400, { paciente: ['El paciente está inactivo. Reactívalo para registrar valoraciones.'] });
        const v: Cuerpo = {
          id: ++idValoracion, paciente: p.id, fecha: cuerpo.fecha,
          peso_kg: decimal(cuerpo.peso_kg, 2), talla_cm: decimal(cuerpo.talla_cm, 2),
          circunferencia_cintura_cm: decimal(cuerpo.circunferencia_cintura_cm, 1),
          notas: cuerpo.notas ?? '', creado_en: new Date().toISOString(),
        };
        v.imc = imc(v);
        valoraciones.push(v);
        return r(201, v);
      }
      if (metodo === 'GET') return r(200, conEdad(p));
      if (metodo === 'DELETE') { p.activo = false; return r(204, null); }
      Object.assign(p, cuerpo);
      return r(200, conEdad(p));
    }

    // ── Valoraciones ──
    if (partes[0] === 'valoraciones') {
      const i = valoraciones.findIndex((v) => v.id === Number(partes[1]));
      if (i < 0) return r(404, { detail: 'No encontrado.' });
      if (metodo === 'DELETE') { valoraciones.splice(i, 1); return r(204, null); }
      const v = valoraciones[i];
      for (const k of ['fecha', 'notas']) if (k in cuerpo) v[k] = cuerpo[k];
      if ('peso_kg' in cuerpo) v.peso_kg = decimal(cuerpo.peso_kg, 2);
      if ('talla_cm' in cuerpo) v.talla_cm = decimal(cuerpo.talla_cm, 2);
      if ('circunferencia_cintura_cm' in cuerpo) v.circunferencia_cintura_cm = decimal(cuerpo.circunferencia_cintura_cm, 1);
      v.imc = imc(v);
      return r(200, v);
    }
    return r(404, { detail: 'No encontrado.' });
  }

  return { responder };
}
