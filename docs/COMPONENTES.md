# Vistas y estructura de la página

> En la v1 este archivo describía componentes Astro (`Header`, `PanelIzquierdo`, `PanelDerecho`, `SeccionNutrientes`, `TarjetaAlimento`). **Ya no existen**: la v2 es una sola página, `src/pages/index.astro`, con cinco vistas. El contenido dinámico lo pinta `app.js` dentro de los contenedores indicados abajo.

## Estructura de `index.astro`

```
<html data-theme data-fs>
  <head>  fuentes (Inter, Lora) · script inline que aplica tema/tamaño antes de pintar
  <body>
    <main #vista-buscar   data-vista="buscar">
    <main #vista-detalle  data-vista="detalle"  hidden>   + .barra-accion (Comparar / Agregar)
    <main #vista-comparar data-vista="comparar" hidden>   + .barra-accion (Agregar A / B)
    <main #vista-lista    data-vista="lista"    hidden>
    <main #vista-ajustes  data-vista="ajustes"  hidden>
    <section #hoja-impresion>      visible solo con @media print
    <nav #nav>                     Buscar | Mi lista (con contador)
    <div #toast>                   avisos (role="status")
```

La vista visible se controla con el atributo `hidden`; `mostrar(vista)` lo alterna.

## Vista Buscar (`#vista-buscar`)

| Elemento | Id / atributo | Quién lo usa |
|---|---|---|
| Título y subtítulo (cambian al elegir B en comparación) | `#titulo-buscar`, `#sub-buscar` | `mostrar()` |
| Chips de población | `#chips-poblacion` · `.chip[data-valor]` | Valores: `niños_y_adultos`, `adultos`, `niños`, `menores_de_dos_anios` |
| Buscador | `#input-busqueda` | `buscarConDebounce()` |
| Chips de grupo | `#chips-grupo` | Se reconstruyen en `cargarGrupos()` |
| Contador de resultados (`aria-live`) | `#contador-resultados` | `renderizarLista()` |
| Lista de tarjetas | `#lista-alimentos` · `.tarjeta[data-id]` | `renderizarLista()` |
| Engranaje de ajustes | `[data-ir="ajustes"]` | Router |

## Vista Detalle (`#vista-detalle`)

Contenedor: `#detalle-contenido` (lo reconstruye `renderizarDetalle()`).

| Zona | Marcas que usa `app.js` |
|---|---|
| Calculadora | `#calc-ops` · `.calc-op[data-g]`, `#calc-gramos`, `#calc-hint` |
| Métricas | `#m-kcal`, `#m-g` y `[data-nut]` para proteína y grasa |
| Filas de nutrientes | `[data-nut="<campo>"]` + `data-u` (unidad); fila con `data-nombre` para el filtro |
| Filtro de nutrientes | `#input-filtro-nutrientes` · `#secciones-nutrientes` |
| Barra inferior | `#btn-comparar`, `#btn-agregar` (texto "Agregar N g") |

`pintarValores()` recalcula solo los `[data-nut]` y las métricas cuando cambia la cantidad.

## Vista Comparar (`#vista-comparar`)

Contenedor `#comparar-contenido`: tarjetas A/B con `[data-cambiar="a|b"]`, leyenda de resaltado y tabla `.tabla-comp`. Nota "Por porción de X g" en `#comp-nota`. Botones `#btn-add-a` y `#btn-add-b`.

## Vista Mi lista (`#vista-lista`)

Contenedor `#lista-contenido`. Botones por fila: `[data-mas]`, `[data-menos]`, `[data-quitar]` (el valor es el **id del guardado**, no un índice). Globales: `#btn-imprimir`, `#btn-vaciar`, `[data-ir="buscar"]`. Contador de la barra inferior: `#contador-guardados`.

## Vista Ajustes (`#vista-ajustes`)

| Grupo | Contenedor | Opciones |
|---|---|---|
| Tamaño de letra | `#ajuste-fs` | `[data-fs]`: `normal`, `grande`, `muy-grande` |
| Apariencia | `#ajuste-tema` | `[data-tema]`: `claro`, `oscuro`, `sistema` |

Ambos usan `role="radiogroup"` / `role="radio"` con `aria-checked`.

## Hoja de impresión (`#hoja-impresion`)

La rellena `imprimirLista()` justo antes de `window.print()`. En pantalla está oculta (`display: none`); en `@media print` se ocultan las vistas y la barra, y se muestra esta hoja en tamaño carta.

## Atributos de navegación

| Atributo | Efecto |
|---|---|
| `data-ir="<vista>"` | Navega a esa vista (delegado en `document`) |
| `data-volver` | Atrás en el historial; si no hay, va a Buscar |
