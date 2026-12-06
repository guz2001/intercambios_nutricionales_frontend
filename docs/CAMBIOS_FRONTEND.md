# Cambios del frontend — v1 → v2

Resumen de lo que cambió en el frontend de NutriConsulta al pasar del diseño de escritorio (v1) al diseño **mobile-first** basado en el prototipo *NutriConsulta v2 — Diseño compatible con backend*. Pensado para quien mantiene `nutricio_backend`: indica qué espera la interfaz del API y qué decisiones quedan abiertas.

Commits de referencia: `fc0105a` (rediseño) y `b6d67fb` (merge con `main`, que ya traía la conexión real con Django).

---

## 1. Qué cambió en la interfaz

| Antes (v1) | Ahora (v2) |
|---|---|
| Layout de escritorio: panel izquierdo de 380 px + panel derecho, con *tabs* como parche en móvil | **Mobile-first**: una vista a la vez, columna centrada (32 rem; 40 rem desde 768 px), barra de navegación inferior |
| 1 pantalla de lista + detalle | 5 vistas: **Buscar · Detalle · Comparar · Mi lista · Ajustes**, más hoja de impresión |
| Detalle con valores fijos por porción | **Calculadora de porción**: ½ porción, 1 porción, 100 g, 2 porciones o gramos libres; todos los valores se recalculan |
| Sin comparación | **Comparar A/B** por porción de A; resalta filas con diferencia ≥ 25 % |
| Panel "Guardar alimentos" | **Mi lista**: totales de energía y macros, % de kcal, stepper de porciones, quitar, vaciar |
| Sin impresión | **Imprimir / PDF** en tamaño carta (`@page letter`) con espacio para paciente y observaciones |
| Un solo tema azul | Tema claro/oscuro/del sistema y 3 tamaños de letra (**Ajustes de lectura**), guardados en el dispositivo |
| Selector de grupo (`<select>`) | Chips horizontales de población y grupo |
| Sin estados de carga/error | *Skeleton* al cargar, mensaje con botón **Reintentar** si falla el API, avisos (*toast*) al guardar |

### Correcciones de diseño y UX incluidas

- `100vh` → `100dvh` y se quitó `overflow: hidden` de `html, body` (la barra del navegador móvil cortaba contenido).
- Objetivos táctiles de 44 px como mínimo (`--tap`).
- Accesibilidad: tarjetas como `<button>`, `role="radiogroup"`/`radio` en ajustes, `aria-pressed` en chips, `aria-live` en contadores y avisos, `:focus-visible`, `prefers-reduced-motion`.
- Todo el texto que viene del API se escapa (`esc()`) antes de insertarse con `innerHTML`.
- Colores y espaciados en variables CSS (sin colores sueltos); fuentes con `<link>` + `preconnect` en vez de `@import` (que bloqueaba el render).
- Tema y tamaño de letra se aplican con un script *inline* en `<head>` antes del primer pintado, para evitar el parpadeo.

### Archivos eliminados

`Header.astro`, `PanelIzquierdo.astro`, `PanelDerecho.astro`, `TarjetaAlimento.astro`, `SeccionNutrientes.astro` y `PanelGuardar.astro`. Toda la página vive ahora en `src/pages/index.astro` y el contenido dinámico lo pinta `src/scripts/app.js`.

---

## 2. Contrato con `nutricio_backend`

La interfaz **mantiene las conexiones** que `main` ya tenía con Django REST Framework. Se reescribió solo la capa visual.

| Método y ruta | Uso en el frontend |
|---|---|
| `GET /api/alimentos/?q=&grupo_id=&poblacion=&page=` | Lista de resultados. Paginada de 20 en 20: se usan `results`, `count` y `next` ("Ver más alimentos") |
| `GET /api/alimentos/:id/` | Detalle del alimento |
| `GET /api/grupos/?poblacion=` | Chips de grupo, **filtrados por la población elegida** |

> **Mi lista no usa el backend.** Esta versión llamaba a `/api/guardados/` (GET, POST, PATCH, DELETE y `/total/`), pero `nutricio_backend` no tiene esas rutas: responden 404 y agregar un alimento siempre fallaba. Desde el 2026-12-05 la lista se guarda en `localStorage` (clave `nutri.lista`) y los totales se calculan en el navegador. Ver §5.

### Convenciones que el frontend asume

- **`cantidad` = número de porciones de referencia.** Al agregar 480 g de un alimento con `porcion_g = 240`, se guarda `cantidad: 2` (redondeado a 3 decimales). Agregar otra vez el mismo alimento suma la cantidad.
- **`porcion_g` son gramos y `unidad_medida` es la medida casera** (p. ej. `"1 cuchara sopera"`). Se muestran como "5 g · 1 cuchara sopera".
- **Población con ñ:** `niños_y_adultos`, `adultos`, `niños`, `menores_de_dos_anios`.
- **Decimales como texto** (`"161.000"`): `normalizar()` los convierte a número una sola vez, al recibirlos.
- **Nombres de vitaminas del API** distintos a los del mock: `vit_a_er`, `ac_pantotenico_mg`, `vit_b12_mcg`, `vit_c_mg`. El mock usa `vita_er`, `pantotenico_mg`, `vitb12_mcg`, `vitc_mg`; `normalizar()` los iguala (ver `docs/APP_JS.md`).

### Configuración

| Variable (`.env`) | Efecto | Por defecto |
|---|---|---|
| `PUBLIC_USE_MOCK` | `true` usa datos locales; cualquier otro valor usa el backend | `false` (backend real) |
| `PUBLIC_API_URL` | URL base del API **con barra final** (producción) | `/api/` |
| `BACKEND_URL` | Solo desarrollo: destino del proxy `/api` | `http://127.0.0.1:8000` |

`astro.config.mjs` conserva el proxy de `/api`; `allowedHosts` está vacío (añade ahí tu dominio de ngrok si lo usas). Hay un `.env.example` con las tres variables.

> Antes `USE_MOCK` era una constante en `app.js` que había que editar a mano. Ahora se decide por entorno, sin tocar el código.

---

## 3. Verificación realizada

- Se probó el flujo completo (buscar → detalle → calculadora → comparar → lista → ajustes → impresión) en Chromium a 390 px, **sin errores de JavaScript**.
- Se probó contra un **backend simulado** que imita las respuestas de DRF descritas arriba (paginación, decimales como texto, nombres reales de vitaminas, `/guardados/` con POST/PATCH/DELETE y totales).
- **2026-12-05:** se contrastó con el Django real de `nutricio_backend`. `alimentos`, `grupos`, el filtro de población y la paginación responden como se esperaba; `/api/guardados/` y `/api/guardados/total/` dan 404 (de ahí el cambio de §5).

---

## 4. Pendientes y puntos a validar

1. **API de guardados en el backend.** Cuando `nutricio_backend` tenga `/api/guardados/`, Mi lista puede volver a sincronizarse con el servidor: basta con cambiar las funciones `fetchGuardados`, `postGuardado`, `patchGuardado`, `deleteGuardado`, `vaciarGuardados` y `fetchTotales` (sección 2 de `app.js`). Mientras tanto, la lista no se comparte entre dispositivos.
2. **Campo `subgrupo`.** El API lo envía en el detalle como texto (p. ej. `"Grasas monoinsaturadas"`); la fila aparece solo si viene con valor.
3. **Nombre de la nutricionista** en la hoja de impresión: está fijo en `app.js`. Podría salir de `GET /api/auth/me/` cuando el frontend use el login.
4. **Pantallas del prototipo que no se recibieron** (01–06: búsqueda y lista inicial): se infirieron del estilo de las demás. Conviene contrastarlas con el diseño.
5. **Fuentes externas.** Inter y Lora se cargan desde Google Fonts; autoalojarlas evita la dependencia y mejora la privacidad.
6. **Ajustes de lectura** (tema y tamaño) viven en `localStorage` del dispositivo; no hay endpoint para ellos.

---

## 5. Correcciones del 2026-12-05

Revisión contra el `nutricio_backend` real (commit `92b4426`):

| Problema | Corrección |
|---|---|
| Mi lista llamaba a `/api/guardados/`, que no existe (404): agregar siempre fallaba | La lista vive en `localStorage` (`nutri.lista`) y los totales se calculan en el navegador |
| Solo se veían los primeros 20 resultados | Botón **"Ver más alimentos"** que pide `?page=n+1` mientras haya `next` |
| Una búsqueda lenta podía pisar los resultados de una más reciente (igual con los grupos) | Cada petición lleva un número y se descartan las respuestas viejas |
| La porción salía como "5 1 cuchara sopera" | Se muestra "5 g · 1 cuchara sopera" (`porcionTxt`) |
| Tras elegir B, "Volver" llevaba a Buscar; con el botón atrás del navegador seguía el modo "elige B"; al recargar en `#detalle` la URL quedaba desfasada | `#buscar` se reemplaza por `#comparar` en el historial, salir de Buscar cancela la elección, la URL refleja la vista real y hay botón "Cancelar comparación" |
| Alimentos sin `kcal` mostraban 0 o NaN | Se muestra "—" |
| Mock: población sin ñ y regla distinta a la del backend | Valores con ñ y la misma tabla `POBLACIONES_EQUIVALENTES` que `apps/alimentos/filters.py`; los grupos mock también se filtran por población |
| CSS: el buscador ignoraba su margen (`<label>` inline), la tabla de comparar no redondeaba esquinas, en escritorio los chips que no cabían quedaban ocultos | `display:block`, `border-collapse: separate`, chips en varias líneas desde 768 px |
| La barra del navegador móvil seguía clara en tema oscuro | `aplicarAjustes()` actualiza `<meta name="theme-color">` |
