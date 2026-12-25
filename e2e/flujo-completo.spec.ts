/**
 * Recorrido completo de la web en Chromium: catálogo público, login (401 y 429),
 * pacientes, valoraciones, archivar/reactivar, duplicado archivado, 404,
 * búsqueda sin tildes, móvil, impresión, sesión expirada y cierre de sesión.
 *
 * Además de cada paso, al final comprueba tres garantías de seguridad:
 *  - la CSP no bloqueó nada (todo lo que usa la web está permitido);
 *  - no se ejecutó ningún alert() (el nombre con HTML no se interpretó);
 *  - el catálogo público nunca envió el token (Authorization).
 *
 * Ejecutar con:  npm run test:e2e
 */
import { expect, test, type Page } from '@playwright/test';
import { API_SIMULADA, USUARIO, USUARIO_BLOQUEADO, crearBackend } from './backend-simulado';

const FILAS = '.tabla-valoraciones tbody tr:not(.fila-notas)';
const XSS = '<img src=x onerror=alert(1)>';

test('recorrido completo de la web', async ({ page, context, baseURL }) => {
  // ── Preparación: backend simulado y vigilancia del navegador ──
  const backend = crearBackend();
  const origenApi = new URL(API_SIMULADA).origin;
  await context.route(`${origenApi}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const r = backend.responder(
      url.pathname.replace(/^\/api\//, '') + url.search,
      req.method(),
      req.postData() ? JSON.parse(req.postData()!) : {},
      req.headers().authorization,
    );
    await route.fulfill({
      status: r.status,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': baseURL!,
        'Access-Control-Expose-Headers': 'Retry-After',
        ...r.headers,
      },
      body: r.body === null ? '' : JSON.stringify(r.body),
    });
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP bloqueó ${e.violatedDirective}: ${e.blockedURI || '(en línea)'}`),
    );
  });

  const violacionesCsp: string[] = [];
  const excepciones: string[] = [];
  const alertas: string[] = [];
  const tokenEnCatalogo: string[] = [];
  page.on('console', (m) => { if (m.text().startsWith('CSP bloqueó')) violacionesCsp.push(m.text()); });
  page.on('pageerror', (e) => excepciones.push(e.message));
  page.on('dialog', async (d) => { alertas.push(d.message()); await d.dismiss(); });
  page.on('request', (req) => {
    if (/\/api\/(alimentos|grupos)/.test(req.url()) && req.headers().authorization) tokenEnCatalogo.push(req.url());
  });

  const iniciarSesion = async (p: Page) => {
    await p.fill('#username', USUARIO.username);
    await p.fill('#password', USUARIO.password);
    await p.click('#btn-entrar');
  };

  await test.step('catálogo público sin sesión', async () => {
    await page.goto('/');
    await expect(page.locator('#contador-resultados')).not.toBeEmpty();
    expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Inter'); }),
      'Google Fonts (Inter) se carga con la CSP').toBe(true);
    // Agregar un alimento a la lista: su barra de macros usa style="flex:…" (style-src-attr de la CSP)
    await page.locator('#lista-alimentos [data-id], #lista-alimentos .tarjeta').first().click();
    await page.locator('#btn-agregar').click();
    await page.locator('#vista-detalle [data-volver]').click();
    await page.locator('#nav-lista').click();
    await expect.poll(() => page.evaluate(() =>
      [...document.querySelectorAll('#lista-contenido [style*="flex"]')].some((s) => Number(getComputedStyle(s).flexGrow) > 0.5),
    ), { message: 'estilos en línea del catálogo aplicados' }).toBe(true);
  });

  await test.step('una página privada sin sesión lleva al login', async () => {
    await page.goto('/pacientes');
    await expect(page).toHaveURL(/\/login\?next=%2Fpacientes/);
  });

  await test.step('login: contraseña incorrecta (401) y demasiados intentos (429)', async () => {
    await page.fill('#username', USUARIO.username);
    await page.fill('#password', 'mala');
    await page.click('#btn-entrar');
    await expect(page.locator('#error-general')).toContainText('Usuario o contraseña incorrectos');

    await page.fill('#username', USUARIO_BLOQUEADO);
    await page.click('#btn-entrar');
    await expect(page.locator('#espera')).toContainText(/Podrás.*2:0\d/);
    await expect(page.locator('#btn-entrar')).toBeDisabled();
    await expect(page.locator('#error-general')).toHaveText(/^Demasiados intentos/);

    await page.reload();
    await expect(page.locator('#btn-entrar'), 'el bloqueo sigue tras recargar').toBeDisabled();
    await page.evaluate(() => localStorage.removeItem('nutri.login.bloqueo'));
    await page.reload();
  });

  await test.step('login correcto', async () => {
    await iniciarSesion(page);
    await expect(page).toHaveURL(`${baseURL}/pacientes`);
    await expect(page.locator('#nombre-usuario')).toHaveText(USUARIO.nombre);
    await expect(page.locator('.estado-vacio')).toContainText('Aún no tienes pacientes');
  });

  await test.step('crear paciente: validación y nombre con HTML', async () => {
    await page.click('text=+ Nuevo paciente');
    await expect(page).toHaveURL(/\/pacientes\/nuevo/);
    await page.click('#btn-guardar');
    expect(await page.locator('.error-campo:not([hidden])').count(), 'el formulario vacío marca los campos obligatorios').toBeGreaterThanOrEqual(6);

    await page.fill('#nombres', XSS);
    await page.fill('#apellidos', 'Pérez');
    await page.selectOption('#tipo_documento', 'CC');
    await page.fill('#numero_documento', 'AB12');
    await page.fill('#fecha_nacimiento', '1990-05-10');
    await page.check('input[name="sexo"][value="F"]');
    await page.click('#btn-guardar');
    await expect(page.locator('#error-numero_documento')).toContainText('solo se permiten dígitos');
    await expect(page.locator('#error-consentimiento_datos')).toContainText('Ley 1581');

    await page.fill('#numero_documento', '1.020.304.050');
    await page.check('#consentimiento_datos');
    await page.click('#btn-guardar');
    await expect(page).toHaveURL(/\/pacientes\/ver\?id=1$/); // y el ?aviso= se quita de la URL
    await expect(page.locator('#p-nombre')).toHaveText(`${XSS} Pérez`);
    await expect(page.locator('#p-nombre img'), 'el nombre no crea etiquetas HTML').toHaveCount(0);
  });

  await test.step('valoraciones: validación, tabla, IMC y gráfica', async () => {
    await expect(page.locator('.estado-vacio').first()).toBeVisible();
    const nueva = async (fecha: string, peso: string, talla: string, cintura = '', notas = '') => {
      await page.click('#btn-nueva-valoracion');
      await page.fill('#v-fecha', fecha);
      await page.fill('#v-peso', peso);
      await page.fill('#v-talla', talla);
      await page.fill('#v-cintura', cintura);
      await page.fill('#v-notas', notas);
      await page.click('#btn-guardar-valoracion');
    };
    await nueva('2026-01-10', '500', '165');
    await expect(page.locator('#error-peso_kg')).toContainText('entre');
    await page.fill('#v-fecha', '1980-01-01');
    await page.fill('#v-peso', '70');
    await page.click('#btn-guardar-valoracion');
    await expect(page.locator('#error-fecha')).toContainText('nacimiento');
    await page.fill('#v-fecha', '2026-01-10');
    await page.click('#btn-guardar-valoracion');
    await expect(page.locator(FILAS)).toHaveCount(1);

    await nueva('2026-04-02', '68.5', '165', '80', 'Buena adherencia.\nSegunda línea <b>no es HTML</b>');
    await expect(page.locator(FILAS)).toHaveCount(2);
    await nueva('2026-06-20', '67', '165');
    await expect(page.locator(FILAS)).toHaveCount(3);

    await expect(page.locator('.grafica svg')).toBeVisible();
    const imc = page.locator(FILAS).first().locator('td').nth(3);
    await expect(imc).toContainText('24,61');
    await expect(imc).toContainText('Normal');
    await expect(page.locator('.cambio').first()).toContainText('−');
    await expect(page.locator('.fila-notas b'), 'las notas no se interpretan como HTML').toHaveCount(0);

    const caja = (await page.locator('.grafica svg').boundingBox())!;
    await page.mouse.move(caja.x + caja.width - 60, caja.y + caja.height / 2);
    await expect(page.locator('.grafica-tooltip')).toContainText('IMC');
  });

  await test.step('editar y eliminar una valoración', async () => {
    await page.locator('button[aria-label^="Editar la valoración"]').last().click();
    await expect(page.locator('#v-peso')).toHaveValue('70');
    await page.fill('#v-peso', '69');
    await page.click('#btn-guardar-valoracion');
    await expect(page.locator('#toast')).toContainText('actualizada');

    await page.locator('button[aria-label^="Eliminar la valoración"]').first().click();
    await page.locator('dialog .btn', { hasText: 'Cancelar' }).click();
    await expect(page.locator(FILAS), 'cancelar no elimina').toHaveCount(3);
    await page.locator('button[aria-label^="Eliminar la valoración"]').first().click();
    await page.locator('dialog .btn-peligro').click();
    await expect(page.locator(FILAS)).toHaveCount(2);
  });

  await test.step('archivar y reactivar desde la lista', async () => {
    await page.click('#btn-archivar');
    await page.locator('dialog .btn-peligro').click();
    await expect(page.locator('#aviso-archivado')).toBeVisible();
    await expect(page.locator('#btn-nueva-valoracion')).toBeDisabled();

    await page.goto('/pacientes');
    await expect(page.locator('.estado-vacio')).toBeVisible();
    await page.click('#filtro-activo >> text=Archivados');
    await expect(page.locator('.fila-archivada')).toBeVisible();
    await expect(page).toHaveURL(/activo=false/);
    await page.click('.fila-archivada >> text=Reactivar');
    await expect(page.locator('#toast')).toContainText('activo de nuevo');
  });

  await test.step('menor de edad y documento de un paciente archivado', async () => {
    const llenar = async () => {
      await page.goto('/pacientes/nuevo');
      await page.fill('#nombres', 'Sofía');
      await page.fill('#apellidos', 'Gómez');
      await page.selectOption('#tipo_documento', 'TI');
      await page.fill('#numero_documento', '123456');
      await page.fill('#fecha_nacimiento', '2015-03-03');
      await page.check('input[name="sexo"][value="F"]');
      await page.check('#consentimiento_datos');
      await page.click('#btn-guardar');
    };
    await llenar();
    await expect(page.locator('#aviso-menor')).toBeVisible();
    await expect(page.locator('#aviso-menor')).toContainText('percentiles OMS');
    await page.click('#btn-archivar');
    await page.locator('dialog .btn-peligro').click();
    await expect(page.locator('#aviso-archivado')).toBeVisible();

    await llenar(); // mismo documento
    await expect(page.locator('#duplicado')).toBeVisible();
    await expect(page.locator('#duplicado-texto')).toContainText('Sofía Gómez');
    await expect(page.locator('#error-general'), 'paciente_inactivo es un dato, no un error').not.toContainText('2');
    await page.click('#btn-reactivar-duplicado');
    await expect(page).toHaveURL(/\/pacientes\/ver\?id=2/);
    await expect(page.locator('#btn-archivar')).toBeVisible();
  });

  await test.step('editar paciente: el consentimiento no se puede quitar', async () => {
    await page.click('#btn-editar');
    await expect(page.locator('#consentimiento_datos')).toBeDisabled();
    await expect(page.locator('#consentimiento_datos')).toBeChecked();
    await page.fill('#telefono', '300 123 4567');
    await page.click('#btn-guardar');
    await expect(page).toHaveURL(/\/pacientes\/ver\?id=2/);
  });

  await test.step('paciente inexistente', async () => {
    // Escribir una URL a mano mientras se renuevan los tokens perdería el
    // refresh nuevo: se espera a que la página termine, como haría una persona.
    await page.waitForLoadState('networkidle');
    for (const id of ['999', 'abc']) {
      await page.goto(`/pacientes/ver?id=${id}`);
      await expect(page.locator('.estado-error')).toContainText('Paciente no encontrado');
    }
  });

  await test.step('búsqueda sin tildes', async () => {
    await page.goto('/pacientes?activo=todos');
    await page.fill('#q', 'sofia');
    await expect(page.locator('#resumen')).toContainText('sofia');
    await expect(page.locator('.tabla tbody tr')).toHaveCount(1);
  });

  await test.step('móvil: la página no desborda a lo ancho', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pacientes/ver?id=1');
    await expect(page.locator('.tabla-valoraciones')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await test.step('impresión de la ficha', async () => {
    await page.goto('/pacientes/ver?id=1');
    await expect(page.locator('.tabla-valoraciones')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('main.vista')).toBeVisible();
    await expect(page.locator('.cab-privada')).toBeHidden();
    await expect(page.locator('.acciones-cabecera')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
  });

  await test.step('sesión expirada (refresh ya usado)', async () => {
    await page.evaluate(() => sessionStorage.setItem('nutri.refresh', 'refresh-ya-usado'));
    await page.goto('/pacientes/ver?id=1');
    await expect(page).toHaveURL(/\/login\?next=%2Fpacientes%2Fver%3Fid%3D1&expirada=1/);
    await expect(page.locator('#aviso')).toContainText('Tu sesión expiró');
  });

  await test.step('volver a entrar regresa a la página pedida; cerrar sesión', async () => {
    await iniciarSesion(page);
    await expect(page).toHaveURL(/\/pacientes\/ver\?id=1/);
    await expect(page.locator('#nombre-usuario')).not.toBeEmpty();
    await page.click('#btn-logout');
    await expect(page).toHaveURL(/\/login\?salida=1/);
    await expect(page.locator('#aviso')).toContainText('Cerraste sesión');
    expect(await page.evaluate(() => sessionStorage.getItem('nutri.refresh'))).toBeNull();
    await page.goto('/pacientes');
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  await test.step('garantías de seguridad', async () => {
    expect(violacionesCsp, 'la CSP no bloqueó nada').toEqual([]);
    expect(alertas, 'no se ejecutó ningún alert() (XSS)').toEqual([]);
    expect(tokenEnCatalogo, 'el catálogo nunca envió el token').toEqual([]);
    expect(excepciones, 'sin errores de JavaScript').toEqual([]);
  });
});
