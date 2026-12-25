import base from '../layouts/Base.astro?raw';
import codigoApi from './api.ts?raw';
import { describe, expect, it, vi } from 'vitest';
import { DESTINO_POR_DEFECTO, destinoSeguro, esNavegacionInterna, formatoEspera, guardarBloqueoLogin, leerBloqueoLogin } from './sesion';

describe('destinoSeguro (parámetro next del login)', () => {
  it('acepta rutas internas con su query', () => {
    expect(destinoSeguro('/pacientes')).toBe('/pacientes');
    expect(destinoSeguro('/pacientes/ver?id=12')).toBe('/pacientes/ver?id=12');
    expect(destinoSeguro('/')).toBe('/');
  });

  it('sin next va a la página por defecto', () => {
    expect(destinoSeguro(null)).toBe(DESTINO_POR_DEFECTO);
    expect(destinoSeguro('')).toBe(DESTINO_POR_DEFECTO);
  });

  it('rechaza redirecciones a otros sitios (redirección abierta)', () => {
    for (const malo of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', 'evil.com/x']) {
      expect(destinoSeguro(malo)).toBe(DESTINO_POR_DEFECTO);
    }
  });

  it('no vuelve al propio login (evita bucles)', () => {
    expect(destinoSeguro('/login')).toBe(DESTINO_POR_DEFECTO);
    expect(destinoSeguro('/login?next=/pacientes')).toBe(DESTINO_POR_DEFECTO);
  });
});

describe('protección de rutas en Base.astro', () => {
  it('usa la misma clave de sessionStorage que api.ts para el refresh', () => {
    const clave = /CLAVE_REFRESH = '([^']+)'/.exec(codigoApi)?.[1];
    expect(clave).toBeTruthy();
    expect(base).toContain(`sessionStorage.getItem('${clave}')`);
  });
});

describe('cuenta atrás del login bloqueado', () => {
  it('formatea los segundos como m:ss', () => {
    expect(formatoEspera(299)).toBe('4:59');
    expect(formatoEspera(60)).toBe('1:00');
    expect(formatoEspera(9)).toBe('0:09');
    expect(formatoEspera(0)).toBe('0:00');
    expect(formatoEspera(-5)).toBe('0:00');
    expect(formatoEspera(3600)).toBe('60:00');
  });

  it('guarda el bloqueo y deja de estar vigente al pasar el tiempo', () => {
    const almacen = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => almacen.get(k) ?? null,
      setItem: (k: string, v: string) => void almacen.set(k, v),
      removeItem: (k: string) => void almacen.delete(k),
    });
    const hasta = guardarBloqueoLogin(300, 1_000);
    expect(hasta).toBe(301_000);
    expect(leerBloqueoLogin(2_000)).toBe(301_000);
    expect(leerBloqueoLogin(301_000)).toBeNull();
    expect(almacen.size).toBe(0); // el bloqueo caducado se limpia
    vi.unstubAllGlobals();
  });
});

describe('navegación durante la renovación de tokens', () => {
  const O = 'https://nutriconsulta.app';
  const clic = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  const enlace = (href: string, target = '', descarga = false) => ({ href, target, hasAttribute: (n: string) => descarga && n === 'download' });

  it('un clic normal a otra página del sitio se protege', () => {
    expect(esNavegacionInterna(clic, enlace(`${O}/pacientes`), O)).toBe(true);
    expect(esNavegacionInterna(clic, enlace('/pacientes/ver?id=2'), O)).toBe(true);
  });

  it('pestaña nueva, teclas, otro sitio o descarga no se tocan (no descargan la página)', () => {
    expect(esNavegacionInterna({ ...clic, ctrlKey: true }, enlace('/pacientes'), O)).toBe(false);
    expect(esNavegacionInterna({ ...clic, button: 1 }, enlace('/pacientes'), O)).toBe(false);
    expect(esNavegacionInterna({ ...clic, defaultPrevented: true }, enlace('/pacientes'), O)).toBe(false);
    expect(esNavegacionInterna(clic, enlace('/pacientes', '_blank'), O)).toBe(false);
    expect(esNavegacionInterna(clic, enlace('https://otro.com/'), O)).toBe(false);
    expect(esNavegacionInterna(clic, enlace('/ficha.pdf', '', true), O)).toBe(false);
  });
});
