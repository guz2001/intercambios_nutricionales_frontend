import base from '../layouts/Base.astro?raw';
import codigoApi from './api.ts?raw';
import { describe, expect, it } from 'vitest';
import { DESTINO_POR_DEFECTO, destinoSeguro } from './sesion';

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
