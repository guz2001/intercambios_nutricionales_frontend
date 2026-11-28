# Estilos — variables CSS y personalización (v2)

Todo el CSS está en `src/styles/global.css`, sin frameworks. Los tokens están en `:root`; el tema oscuro los redefine en `:root[data-theme='dark']`. **Todas las medidas están en `rem`**, de modo que "Tamaño de letra" escala la interfaz entera.

## Variables

### Colores (tema claro → oscuro)

| Variable | Claro | Oscuro | Uso |
|---|---|---|---|
| `--bg` | `#faf5ec` | `#1c1914` | Fondo de la página |
| `--surface` | `#ffffff` | `#26231d` | Tarjetas, campos |
| `--surface-2` | `#f3ecdd` | `#2e2a22` | Campos secundarios, fondo del stepper |
| `--border` | `#e9dfc9` | `#3a352b` | Bordes y separadores |
| `--text` / `--muted` | `#26210f` / `#7a7260` | `#f4eedf` / `#b5ac97` | Texto principal / secundario |
| `--primary` | `#4b5a1b` | `#b7c77b` | Verde oliva: acciones, selección |
| `--on-primary` | `#ffffff` | `#1f2410` | Texto sobre `--primary` |
| `--primary-soft` | `#eceed8` | `#353b1a` | Fondo de seleccionados y píldoras |
| `--accent` / `--accent-soft` | `#b4492a` / `#f6e0d8` | `#ee9a78` / `#3d2a22` | Terracota: energía, alimento B, quitar |
| `--highlight` | `#faf1dc` | `#34301f` | Filas con diferencia ≥ 25 % |
| `--hero` / `--hero-card` | `#3d4817` / `#4e5c22` | `#2c3513` / `#3a4519` | Tarjeta de totales |
| `--seg-prot/cho/fat` | `#c3d38a` / `#e2b95a` / `#e08a68` | (igual) | Barra de reparto de energía |
| `--focus` | `#2f6fed` | (igual) | Anillo de foco |

### Tipografía y medidas

| Variable | Valor | Nota |
|---|---|---|
| `--font-sans` | Inter | Texto e interfaz |
| `--font-serif` | Lora | Títulos y nombres de alimento (`h1`–`h3`, `.serif`) |
| `--r-sm/md/lg/xl` | 0,625 / 0,875 / 1,25 / 1,5 rem | Radios |
| `--tap` | 2,75 rem (44 px) | Alto mínimo de botones y chips |
| `--nav-h` | 4,5 rem | Espacio reservado a la barra inferior |
| `--col` | 32 rem (40 rem ≥ 768 px) | Ancho máximo de la columna |

## Cambiar la paleta

Edita los valores en `:root` (claro) y en `:root[data-theme='dark']` (oscuro). No uses colores sueltos en los componentes: usa siempre una variable, o el oscuro quedará inconsistente. Comprueba el contraste del par texto/fondo en ambos temas.

## Atributos que controlan el tema (los pone JavaScript)

| Atributo en `<html>` | Valores | Efecto |
|---|---|---|
| `data-theme` | `light`, `dark` | Selecciona el conjunto de variables |
| `data-fs` | `normal`, `grande`, `muy-grande` | `font-size` de `<html>`: 100 %, 112,5 %, 125 % |

## Clases de estado

| Clase / atributo | Dónde | Quién lo cambia |
|---|---|---|
| `[aria-pressed="true"]` | `.chip`, `.calc-op` | `app.js` |
| `[aria-checked="true"]` | `.fs-op`, `.tema-op` | `aplicarAjustes()` |
| `[aria-current="page"]` | `.nav-btn` | `mostrar()` |
| `.visible` | `.toast` | `toast()` |
| `[hidden]` | vistas, filas de nutrientes | `mostrar()`, `filtrarNutrientes()` (hay `[hidden]{display:none!important}`) |

Se usan atributos ARIA como estado visual para que lo que ve el usuario y lo que leen los lectores de pantalla no puedan desincronizarse.

## Estructura de `global.css`

`TOKENS` → `RESET` → `LAYOUT` → `BOTONES` → `CHIPS Y PÍLDORAS` → `BUSCAR` → `DETALLE` → `COMPARAR` → `MI LISTA` → `NAV INFERIOR` → `AJUSTES` → `TOAST` → `ESCRITORIO` → `IMPRESIÓN`.

## Responsive

Diseño **mobile-first**: los estilos base son los de móvil. Solo hay un punto de corte, `@media (min-width: 768px)`, que ensancha la columna a 40 rem y añade espacio superior. No hay layout de dos paneles.

## Impresión

`@media print` oculta vistas, barra de navegación, barra de acción y *toast*, y muestra `.hoja` con `@page { size: letter; margin: 18mm }`. Para cambiar el formato de la hoja edita el bloque `IMPRESIÓN` y la función `imprimirLista()` de `app.js`.

## Accesibilidad en los estilos

- `:focus-visible` con anillo de 3 px en todos los controles.
- `@media (prefers-reduced-motion: reduce)` desactiva animaciones y transiciones.
- Objetivos táctiles ≥ `--tap`; el campo de búsqueda usa 16 px (1 rem) mínimo para evitar el zoom automático de iOS.
