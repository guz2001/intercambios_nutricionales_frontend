# Arquitectura de NutriConsulta (v2)

## Visión general

```
┌────────────────────────── Navegador ──────────────────────────┐
│  index.astro  (HTML estático: 5 vistas + hoja de impresión)    │
│       │  ids / data-vista                                      │
│       ▼                                                        │
│  app.js  ──►  estado  ──►  render*()  ──►  DOM                 │
│     │                                                          │
│     ├─ API (getJSON) ──► /api/*  ──proxy──►  nutricio_backend  │
│     └─ USE_MOCK=true ──► src/mock/*  +  localStorage           │
└────────────────────────────────────────────────────────────────┘
```

- **Astro** genera el HTML una sola vez (`npm run build`); no hay SSR ni rutas múltiples.
- **`app.js`** (JavaScript vanilla, un solo módulo) contiene todo el estado y la lógica.
- **`global.css`** define el sistema de diseño (variables, claro/oscuro, escala de letra) y los estilos de impresión.
- No hay frameworks de UI: cero dependencias en producción salvo Astro.

## Vistas y navegación

Cada vista es un `<main data-vista="…">`. El *router* es por hash (`#buscar`, `#detalle`, `#comparar`, `#lista`, `#ajustes`) para que el botón Atrás del navegador funcione:

```
        ┌──────────┐  tarjeta   ┌──────────┐  Comparar  ┌───────────┐
 ──────►│  buscar  │──────────►│  detalle │──────────►│  buscar   │ (elige B)
        └────┬─────┘            └────┬─────┘            └─────┬─────┘
             │ nav                   │ Agregar                │ tarjeta
             ▼                       ▼                        ▼
        ┌──────────┐            toast + localStorage     ┌───────────┐
        │  lista   │◄──────────── guardados ─────────────│ comparar  │
        └────┬─────┘                                     └───────────┘
             │ Imprimir/PDF → window.print()
        ┌──────────┐
        │ ajustes  │  (engranaje de Buscar)
        └──────────┘
```

**Guardas** (`mostrar()`): `#detalle` sin alimento elegido y `#comparar` sin A y B redirigen a `#buscar` (p. ej. al recargar la página) y la URL se corrige con `history.replaceState`. Salir de Buscar cancela la elección para comparar. La barra inferior solo se muestra en Buscar y Mi lista.

## Flujo de datos

1. `init()` → carga ajustes → registra eventos → pinta la vista según el hash → `cargarGrupos()` → `buscarYRenderizar()` → `cargarGuardados()`.
2. Cambiar **población** recarga los grupos (`/grupos/?poblacion=`), reinicia el grupo a "Todos" y vuelve a buscar.
3. Escribir en el buscador dispara la búsqueda con *debounce* de 300 ms. Las respuestas de búsquedas anteriores que lleguen tarde se descartan. "Ver más alimentos" pide la página siguiente (20 por página).
4. Elegir un alimento pide `/alimentos/:id/` y abre el detalle; la calculadora solo recalcula números en el DOM (no recrea el `input`, para conservar el foco).
5. **Agregar** → `postGuardado()` (localStorage) → `cargarGuardados()` (lista + totales) → actualiza el contador de la barra inferior.

## Estado (`estado` en `app.js`)

| Campo | Contenido |
|---|---|
| `poblacion`, `busqueda`, `grupoId` | Filtros de la vista Buscar |
| `alimentos`, `total`, `pagina`, `hayMas` | Resultados acumulados, `count` y estado de la paginación |
| `actual`, `gramos` | Alimento en detalle y cantidad de la calculadora |
| `comp.a`, `comp.b`, `eligiendo` | Comparación y qué lado se está eligiendo |
| `guardados`, `totales` | Mi lista y sus totales (de `localStorage`) |

La lista de trabajo vive en `localStorage` (clave `nutri.lista`) porque `nutricio_backend` aún no tiene `/api/guardados/`. Los totales y el reparto de energía se calculan en `app.js`.

## Capa de datos y modo mock

Todas las llamadas al API pasan por `getJSON()` y por las funciones `fetch*`. Con `PUBLIC_USE_MOCK=true` cada una tiene una rama local que devuelve **la misma forma** que el backend. Así hay un único camino de renderizado para ambos modos. Las funciones de Mi lista (`fetchGuardados`, `postGuardado`, `patchGuardado`, `deleteGuardado`, `vaciarGuardados`, `fetchTotales`) usan `localStorage` en ambos modos.

`normalizar()` es el único punto que adapta el JSON del backend: decimales-texto → número y alias de nombres de campo. Si el backend cambia un nombre, se corrige ahí.

## Decisiones de diseño

| Decisión | Motivo |
|---|---|
| Un solo `index.astro` con vistas, sin componentes Astro | El contenido es dinámico; los componentes v1 solo envolvían HTML estático y duplicaban los ids que usa el JS |
| Router por hash | Atrás/adelante nativos sin dependencias ni configuración de servidor |
| Delegación de eventos en los contenedores | Las tarjetas y filas se recrean en cada render; un listener por contenedor evita fugas y rebinds |
| `rem` en todo el CSS | "Tamaño de letra" cambia el `font-size` de `<html>` y escala toda la interfaz |
| Colores y sombras en variables CSS | Tema oscuro = redefinir variables en `[data-theme='dark']` |
| Impresión con `window.print()` y una hoja oculta | Sin librerías de PDF; el navegador "Guardar como PDF" ya cubre el caso |
| Escapar todo dato del API (`esc()`) | Se usa `innerHTML`; un nombre con `<` no debe romper ni inyectar HTML |

## Riesgos conocidos al evolucionar

- Los `id`/`data-*` de `index.astro` son el contrato con `app.js`. Renombrarlos sin actualizar el JS falla en silencio.
- Cualquier acción que cambie la lista debe terminar en `cargarGuardados()`; si no, la lista y el contador quedan desfasados de lo guardado.
- Ver `docs/CAMBIOS_FRONTEND.md` §4 para los puntos pendientes (API de guardados, subgrupo, impresión).
