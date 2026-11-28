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
| `GET /api/alimentos/?q=&grupo_id=&poblacion=` | Lista de resultados. Respuesta paginada: se usa `results` y `count` |
| `GET /api/alimentos/:id/` | Detalle del alimento |
| `GET /api/grupos/?poblacion=` | Chips de grupo, **filtrados por la población elegida** |
| `GET /api/guardados/` | Lista de trabajo (`results`: `{ id, alimento, cantidad }`) |
| `POST /api/guardados/` | Agregar: cuerpo `{ alimento_id, cantidad }` |
| `DELETE /api/guardados/:id/` | Quitar (responde 204 sin cuerpo) |
| `GET /api/guardados/total/` | Totales ya sumados: `kcal, proteina_g, grasa_total_g, cho_g, porcion_g, items` |
| `PATCH /api/guardados/:id/` | **Sin verificar** — ver §4 |

### Convenciones que el frontend asume

- **`cantidad` = número de porciones de referencia.** El backend multiplica `kcal × cantidad`. Al agregar 480 g de un alimento con `porcion_g = 240`, se envía `cantidad: 2` (redondeado a 3 decimales).
- **Población con ñ:** `niños_y_adultos`, `adultos`, `niños`, `menores_de_dos_anios`.
- **Decimales como texto** (`"161.000"`): `normalizar()` los convierte a número una sola vez, al recibirlos.
- **Nombres de vitaminas del API** distintos a los del mock: `vit_a_er`, `ac_pantotenico_mg`, `vit_b12_mcg`, `vit_c_mg`. El mock usa `vita_er`, `pantotenico_mg`, `vitb12_mcg`, `vitc_mg`; `normalizar()` los iguala (ver `docs/APP_JS.md`).

### Configuración

| Variable (`.env`) | Efecto | Por defecto |
|---|---|---|
| `PUBLIC_USE_MOCK` | `true` usa datos locales; cualquier otro valor usa el backend | `false` (backend real) |
| `PUBLIC_API_URL` | URL base del API **con barra final** (producción) | `/api/` |
| `BACKEND_URL` | Solo desarrollo: destino del proxy `/api` | `http://127.0.0.1:8000` |

`astro.config.mjs` conserva el proxy de `/api` y el `allowedHosts` de ngrok que ya tenía `main`. Hay un `.env.example` con las tres variables.

> Antes `USE_MOCK` era una constante en `app.js` que había que editar a mano. Ahora se decide por entorno, sin tocar el código.

---

## 3. Verificación realizada

- Se probó el flujo completo (buscar → detalle → calculadora → comparar → lista → ajustes → impresión) en Chromium a 390 px, **sin errores de JavaScript**.
- Se probó contra un **backend simulado** que imita las respuestas de DRF descritas arriba (paginación, decimales como texto, nombres reales de vitaminas, `/guardados/` con POST/PATCH/DELETE y totales).
- **No se probó contra el Django real** de `nutricio_backend`.

---

## 4. Pendientes y puntos a validar

1. **`PATCH /api/guardados/:id/`.** Los botones **+** y **−** de Mi lista lo usan para cambiar `cantidad`. `main` solo tenía POST y DELETE. Si el endpoint no existe o rechaza el cuerpo, la interfaz muestra "No se pudo actualizar la lista" y recarga el estado del servidor. Alternativa si no se quiere habilitar: quitar el stepper y dejar solo quitar/agregar.
2. **Solo se muestra la primera página** de `/api/alimentos/`. Si hay más resultados que el tamaño de página, la interfaz indica "Mostrando N de total", pero no pagina.
3. **Duplicados en guardados.** Agregar dos veces el mismo alimento envía dos POST. Si el backend no suma, aparecerán dos filas; el mock sí las suma. Conviene definir la regla en el backend.
4. **Datos del mock sin migrar a la ñ.** "Lenteja cocida" conserva `ninos_y_adultos` (sin ñ) y `filtrarMocks()` compara con `niños_y_adultos`, por lo que no aparece en modo mock. No afecta al modo backend; se corrige cambiando ese valor en `src/mock/alimentos.js`.
5. **Campo `subgrupo`.** El prototipo lo muestra, pero ni el mock ni el API lo documentan; la fila aparece solo si el API lo envía.
6. **Pantallas del prototipo que no se recibieron** (01–06: búsqueda y lista inicial): se infirieron del estilo de las demás. Conviene contrastarlas con el diseño.
7. **Fuentes externas.** Inter y Lora se cargan desde Google Fonts; autoalojarlas evita la dependencia y mejora la privacidad.
8. **Ajustes de lectura** (tema y tamaño) viven en `localStorage` del dispositivo; no hay endpoint para ellos.
