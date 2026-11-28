# Referencia de `src/scripts/app.js` (v2)

Un solo módulo, organizado en 8 secciones. Se carga desde `index.astro` con `import '../scripts/app.js'` y arranca con `init()`.

## Índice

1. [Config y estado](#1-config-y-estado)
2. [API](#2-api)
3. [Utilidades](#3-utilidades)
4. [Buscar y Detalle](#4-buscar-y-detalle)
5. [Comparar](#5-comparar)
6. [Mi lista e impresión](#6-mi-lista-e-impresión)
7. [Ajustes](#7-ajustes)
8. [Router e init](#8-router-e-init)

---

## 1. Config y estado

| Constante | Valor | Nota |
|---|---|---|
| `USE_MOCK` | `import.meta.env.PUBLIC_USE_MOCK === 'true'` | Por defecto **usa el backend** |
| `API_BASE_URL` | `PUBLIC_API_URL \|\| '/api/'`, siempre con barra final | Las rutas se concatenan sin `/` inicial: `API_BASE_URL + 'alimentos/'` |
| `NUTRICIONISTA` | `'Paula Valentina Rojas'` | Solo para la hoja impresa |
| `POBLACIONES` | clave del API → texto | Claves con ñ: `niños_y_adultos`, `niños` |
| `SECCIONES` / `TODOS` | `[campo, etiqueta, unidad]` | **Fuente única** de nutrientes: alimenta el detalle, el filtro y la tabla comparativa |

Para agregar un nutriente: añade una fila en `SECCIONES` con el **nombre de campo del backend**; aparece solo en detalle y comparación.

`estado`: ver `docs/ARQUITECTURA.md`.

## 2. API

| Función | Petición | Devuelve |
|---|---|---|
| `getJSON(path, opts)` | `fetch(API_BASE_URL + path)`; lanza error si `!res.ok`; devuelve `null` en 204 | JSON |
| `fetchAlimentos({q, grupo_id, poblacion})` | `GET alimentos/?…` | Array normalizado; guarda `estado.total` (= `count`) |
| `fetchDetalle(id)` | `GET alimentos/:id/` | Alimento normalizado |
| `fetchGrupos(poblacion)` | `GET grupos/?poblacion=` | Array de `{id, nombre}` |
| `fetchGuardados()` | `GET guardados/` | `[{ id, alimento, cantidad }]` |
| `postGuardado(alimento, cantidad)` | `POST guardados/` `{alimento_id, cantidad}` | — |
| `patchGuardado(id, cantidad)` | `PATCH guardados/:id/` `{cantidad}` | — (**no verificado**) |
| `deleteGuardado(id)` | `DELETE guardados/:id/` | — |
| `fetchTotales()` | `GET guardados/total/` | `{kcal, proteina_g, grasa_total_g, cho_g, porcion_g, items}` en números |

`resultados(d)` acepta tanto un array como `{results: [...]}`.

### `normalizar(alimento)`

Se aplica a todo alimento recibido (también a los de `guardados`). Hace dos cosas:

1. **Alias de campos:** si falta `vit_a_er`, `ac_pantotenico_mg`, `vit_b12_mcg` o `vit_c_mg` pero existe el nombre del mock (`vita_er`, `pantotenico_mg`, `vitb12_mcg`, `vitc_mg`), copia el valor.
2. **Decimales-texto → número** en los campos cuyo nombre cumple `ES_NUMERICO` (`kcal`, `*_g`, `*_mg`, `*_mcg`, `*_er`).

> Si el backend renombra o agrega un campo numérico con otro sufijo, hay que ampliar `ES_NUMERICO` o llegará como texto.

### Modo mock

Con `USE_MOCK` cada función usa `src/mock/*` y, para guardados, `localStorage` (`nutri.guardados.mock`) con la misma forma `{id, alimento, cantidad}`. `postGuardado` mock **suma** `cantidad` si el alimento ya estaba.

## 3. Utilidades

| Función | Qué hace |
|---|---|
| `$`, `$$` | `querySelector` / `querySelectorAll` (este devuelve array) |
| `esc(s)` | Escapa `& < > " '` — **obligatorio** para todo dato externo en `innerHTML` |
| `num(v)` | Formato `es`: hasta 1 decimal; hasta 2 si \|v\| < 1 (p. ej. `0,01`) |
| `val(v, unidad)` | `"12 g"`; devuelve `—` si es nulo o no numérico (el cero **sí** se muestra: `0 g`) |
| `factor(a, g)`, `escalado(a, key, g)` | Escalan a la cantidad elegida: `valor × gramos / porcion_g` (los valores del API son por porción de referencia) |
| `toast(msg)` | Aviso temporal de 2,2 s (`role="status"`) |

## 4. Buscar y Detalle

| Función | Descripción |
|---|---|
| `buscarYRenderizar()` | Muestra *skeleton*, pide alimentos, pinta; si falla, muestra error con botón **Reintentar** |
| `buscarConDebounce()` | Espera 300 ms tras la última tecla |
| `renderizarLista()` | Tarjetas y contador ("Mostrando N de total" si hay más páginas) |
| `cargarGrupos()` | Reconstruye los chips de grupo para la población actual y reinicia `grupoId` |
| `elegirAlimento(id)` | Pide el detalle. Si `estado.eligiendo` está activo, lo asigna a la comparación; si no, abre Detalle |
| `opcionesCalc(a)` | Opciones de la calculadora (½, 1, 100 g, 2 porciones; omite "100 g" si la porción ya es 100) |
| `renderizarDetalle()` | Construye el detalle completo |
| `pintarValores()` | Recalcula solo números, chips activos, pista "= N porciones" y texto del botón Agregar |
| `filtrarNutrientes(texto)` | Oculta filas/secciones que no coinciden |

La entrada de gramos acepta coma o punto, entre 0 y 10 000 g; valores no válidos se ignoran y el texto se normaliza al salir del campo.

## 5. Comparar

- `iniciarComparacion(slot, base)`: fija A (o limpia B), marca `estado.eligiendo` y va a Buscar.
- `renderizarComparar()`: escala **ambos** alimentos a la porción de A (`porcion_g`). Resalta la fila si `|A−B| / max(A,B) ≥ 25 %`.

## 6. Mi lista e impresión

| Función | Descripción |
|---|---|
| `cargarGuardados()` | Pide guardados y totales en paralelo, actualiza el contador y, si Mi lista está visible, la repinta |
| `agregarALista(alimento, gramos)` | `cantidad = gramos / porcion_g` (3 decimales) → `POST` → `cargarGuardados()` → aviso |
| `totales()` | Lee `estado.totales` del backend y calcula el reparto de energía con Atwater (4/4/9 kcal/g) |
| `renderizarLista_()` | Tarjeta de totales, barra de macros y una fila por guardado (el sufijo `_` evita chocar con `renderizarLista` de Buscar) |
| `imprimirLista()` | Rellena `#hoja-impresion` y llama a `window.print()` |

Las acciones de fila (`+`, `−`, quitar, vaciar) llaman al backend y **siempre** terminan en `cargarGuardados()`. `−` se deshabilita cuando `cantidad − 1 ≤ 0`. Vaciar envía un `DELETE` por fila.

## 7. Ajustes

Objeto `ajustes = { fs, tema }`, guardado en `localStorage` (`nutri.ajustes`).

- `aplicarAjustes()`: pone `data-theme` (`light`/`dark`; `sistema` sigue `prefers-color-scheme` y reacciona a cambios) y `data-fs` en `<html>`.
- El script *inline* de `<head>` aplica lo mismo antes del primer pintado; si cambias las claves, cámbialas en ambos sitios.

## 8. Router e init

| Función | Descripción |
|---|---|
| `navegar(vista)` | Cambia el hash (o repinta si ya es el actual) |
| `mostrar(vista)` | Aplica guardas, alterna `hidden`, marca la pestaña activa, ajusta títulos y hace *scroll* arriba |
| `registrarEventos()` | Todos los listeners (delegados en contenedores) |
| `init()` | Ajustes → eventos → vista inicial → grupos → alimentos → guardados |

### Manejo de errores

- Lista de alimentos: mensaje + **Reintentar**.
- Grupos: se registra en consola y la búsqueda sigue funcionando sin ese filtro.
- Detalle, agregar y acciones de lista: aviso (*toast*) y, en la lista, recarga desde el servidor.
