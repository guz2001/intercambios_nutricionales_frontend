# NutriConsulta — Frontend

Interfaz web **mobile-first** para consultar la composición nutricional de alimentos, diseñada para nutricionistas. Permite buscar por nombre, filtrar por población y grupo alimentario, calcular valores según la cantidad que va a comer el paciente, comparar dos alimentos, armar una lista de trabajo con totales e imprimirla en PDF. Incluye modo oscuro y tamaño de letra ajustable.

Además tiene un **área privada** para la nutricionista (inicio de sesión con JWT): pacientes y sus valoraciones (peso, talla, cintura, IMC y su evolución). El catálogo sigue siendo público y nunca envía el token.

> Versión 2: rediseño según el prototipo *NutriConsulta v2*. Resumen de cambios en [docs/CAMBIOS_FRONTEND.md](docs/CAMBIOS_FRONTEND.md).

---

## Pantallas

| Vista | Qué permite |
|---|---|
| **Buscar** | Chips de población y grupo, buscador con *debounce*, resultados con energía y macros |
| **Detalle** | Calculadora de porción (½, 1, 100 g, 2 porciones o gramos libres), 30+ nutrientes, filtro de nutrientes |
| **Comparar** | Dos alimentos lado a lado; resalta diferencias de 25 % o más |
| **Mi lista** | Totales de energía y macros, % de kcal, cantidades editables, imprimir / PDF |
| **Ajustes** | Tamaño de letra (3) y apariencia: claro, oscuro o igual que el sistema |

### Área privada (requiere iniciar sesión)

| Ruta | Qué permite |
|---|---|
| `/login` | Inicio de sesión. Vuelve a la página de `?next=` (solo rutas internas). Ante demasiados intentos (429) bloquea el botón con una cuenta atrás |
| `/pacientes` | Tabla paginada, búsqueda, filtro activos / archivados / todos, archivar (con confirmación) y reactivar |
| `/pacientes/nuevo` · `/pacientes/editar?id=` | Formulario con consentimiento de datos (Ley 1581 de 2012). Si el documento es de un paciente archivado, ofrece reactivarlo |
| `/pacientes/ver?id=` | Datos y edad, aviso de percentiles OMS en menores, valoraciones con IMC, clasificación OMS (adultos), cambio y gráfica de evolución; crear, editar y eliminar |

> Agrega capturas en `docs/screenshots/` y enlázalas aquí.

---

## Stack tecnológico

| Herramienta | Versión | Rol |
|---|---|---|
| [Astro](https://astro.build) | 7.x | Framework de componentes y build |
| JavaScript vanilla | ES2020+ | Lógica del catálogo (`src/scripts/app.js`) |
| TypeScript | — | Sesión, API y área privada (`src/lib/`) |
| [Vitest](https://vitest.dev) | 5.1.2 | Tests (`npm test`), solo en desarrollo |
| [Playwright](https://playwright.dev) | 1.65.2 | Prueba en un navegador real (`npm run test:e2e`), solo en desarrollo |
| CSS custom con variables | — | Estilos sin frameworks externos |
| Inter y Lora | — | Tipografía (cargada desde Google Fonts) |
| Node.js | 22.12+ | Entorno de desarrollo (`engines` de `package.json`) |

No se usa Tailwind, React, Vue ni ninguna UI library. Cero dependencias de componentes en producción.

---

## Estructura de carpetas

```
nutricion_frontend/
├── public/                    # Archivos estáticos (favicon)
├── src/
│   ├── mock/
│   │   ├── alimentos.js       # 8 alimentos mock + filtrarMocks() y obtenerMockPorId()
│   │   └── grupos.js          # 6 grupos mock
│   ├── components/
│   │   ├── CabeceraPrivada.astro   # Barra de las páginas con sesión (nombre y "Cerrar sesión")
│   │   └── FormularioPaciente.astro
│   ├── layouts/
│   │   └── Base.astro         # Plantilla de login y pacientes; `privada` exige sesión
│   ├── lib/                   # TypeScript (con tests *.test.ts al lado)
│   │   ├── api.ts             # Cliente HTTP: tokens, refresh único, errores en español
│   │   ├── sesion.ts          # Redirección segura tras el login, cabecera, bloqueo por 429
│   │   ├── pacientes.ts       # Tipos, llamadas y validaciones de pacientes y valoraciones
│   │   ├── ui.ts              # DOM seguro (solo textContent), estados, diálogo, avisos
│   │   ├── grafica-imc.ts     # Gráfica SVG de evolución del IMC
│   │   └── paginas/           # Lógica de cada página privada
│   ├── pages/
│   │   ├── index.astro        # Catálogo: 5 vistas, barra de navegación, hoja de impresión
│   │   ├── login.astro
│   │   └── pacientes/         # index, nuevo, editar, ver
│   ├── scripts/
│   │   └── app.js             # Estado, API (nutricio_backend / mock), render, router por hash
│   └── styles/
│       └── global.css         # Tokens (claro/oscuro, escala de letra), vistas e impresión
├── docs/
│   ├── CAMBIOS_FRONTEND.md    # Cambios v1 → v2, contrato con el backend y pendientes
│   ├── ARQUITECTURA.md        # Vistas, flujo de datos, estado y decisiones
│   ├── COMPONENTES.md         # Vistas de index.astro y los ids que usa app.js
│   ├── APP_JS.md              # Referencia de cada función de app.js
│   ├── ESTILOS.md             # Variables CSS, temas e impresión
│   └── MOCK_DATA.md           # Mock vs backend real y checklist para el backend
├── astro.config.mjs           # Proxy /api (dev) y Content-Security-Policy
├── vitest.config.ts
├── vercel.json                # Cabeceras de seguridad en Vercel (anti-clickjacking)
├── .env.example               # Variables de entorno soportadas
├── package.json
└── README.md                  # Este archivo
```

---

## Cómo correr el proyecto localmente

### 1. Requisitos previos

- Node.js 22.12 o superior (lo exige Astro 7)
- npm (incluido con Node.js)

### 2. Instalar dependencias

```bash
cd nutricion_frontend
npm install
```

### 3. Iniciar el servidor de desarrollo

```bash
npm run dev
```

El servidor arranca en **http://localhost:4321**.

También puedes usar los comandos de Astro CLI directamente:

```bash
# Modo background (no bloquea la terminal)
astro dev --background

# Ver estado del servidor en background
astro dev status

# Ver logs del servidor en background
astro dev logs

# Detener el servidor en background
astro dev stop
```

### 4. Build para producción

```bash
npm run build       # Genera la carpeta dist/
npm run preview     # Previsualiza el build en localhost (con la CSP real)
npm test            # Tests con Vitest
npm run test:e2e    # Prueba completa en Chromium (ver abajo)
```

### 5. Prueba en el navegador (e2e)

`npm run test:e2e` compila la web en `dist-e2e/`, la sirve en `http://127.0.0.1:4323` y
recorre todo en un Chromium de verdad: catálogo, login (401 y 429), pacientes, valoraciones,
gráfica, archivar y reactivar, móvil, impresión, sesión expirada y cierre de sesión. Al final
comprueba que la CSP no bloqueó nada, que ningún texto se interpretó como HTML y que el
catálogo nunca envió el token.

**No necesita backend:** el API se simula dentro de la prueba (`e2e/backend-simulado.ts`), y el
catálogo usa una muestra de 8 alimentos (`e2e/datos/catalogo.json`). La web se compila apuntando
a un dominio que no existe (`api.e2e.invalid`), así que nunca toca datos reales.

La primera vez, instala el navegador. En Linux/WSL, Chromium también necesita unas librerías
del sistema (pide la contraseña de `sudo`):

```bash
npx playwright install chromium --only-shell
sudo npx playwright install-deps chromium
```

Si algo falla, `npx playwright show-report` abre un informe con capturas y la traza del fallo.

> La CSP solo se aplica en el build (`npm run build` / `npm run preview`), no en `npm run dev`. Pruébala ahí antes de desplegar.

---

## Cómo conectar el backend Django

Por defecto la app **usa `nutricio_backend`**; no hay que editar código.

### Variables de entorno (copia `.env.example` a `.env`)

| Variable | Uso | Por defecto |
|---|---|---|
| `PUBLIC_USE_MOCK` | `true` = datos locales del **catálogo** (sin backend). El área privada siempre necesita el backend | `false` |
| `PUBLIC_API_URL` | Producción: URL base del API **con barra final**, p. ej. `https://<servicio>.onrender.com/api/`. También define `connect-src` de la CSP | `/api/` |
| `BACKEND_URL` | Solo desarrollo: destino del proxy `/api` | `http://127.0.0.1:8000` |

- `.env` está en `.gitignore`: **no subas URLs privadas, usuarios ni contraseñas** al repositorio. Las cuentas de nutricionista se crean en el `/admin/` del backend.
- Las variables `PUBLIC_*` se **incrustan al compilar**: si cambias `PUBLIC_API_URL` en Vercel, hay que volver a desplegar.

En desarrollo, `astro.config.mjs` reenvía `/api/*` a `BACKEND_URL`, así que no hace falta configurar CORS. El backend local acepta el puerto 4321.

### Producción (Vercel + Render)

1. **Vercel** → *Settings → Environment Variables*: `PUBLIC_API_URL=https://<servicio>.onrender.com/api/` (con barra final). Vuelve a desplegar.
2. **Render** (backend) → variable `CORS_ALLOWED_ORIGINS` con la URL **exacta** del frontend, **sin barra final**: `https://<tu-app>.vercel.app`. Con barra (`…vercel.app/`) o con otra URL, el navegador bloquea todas las peticiones.
   - Las *preview* de Vercel tienen otra URL (`…-git-rama-….vercel.app`): no podrán iniciar sesión salvo que también las añadas.
3. Comprueba en el navegador (pestaña Consola) que no haya errores de CORS ni de CSP.

### Endpoints consumidos

Catálogo (público, **sin** `Authorization`): `GET /api/alimentos/?q=&grupo_id=&poblacion=&page=` · `GET /api/alimentos/:id/` · `GET /api/grupos/?poblacion=`.

Sesión: `POST /api/auth/token/` · `POST /api/auth/token/refresh/` · `POST /api/auth/logout/` · `GET /api/auth/me/`.

Área privada (con `Authorization: Bearer`): `/api/pacientes/` (GET con `?q=&activo=true|false|todos&page=`, POST) · `/api/pacientes/:id/` (GET, PATCH, DELETE = archivar) · `/api/pacientes/:id/valoraciones/` (GET, POST) · `/api/valoraciones/:id/` (PATCH, DELETE).

Las listas vienen paginadas de 20 en 20; el botón **"Ver más alimentos"** pide la página siguiente.

Detalle del contrato, convenciones y pendientes: [docs/CAMBIOS_FRONTEND.md](docs/CAMBIOS_FRONTEND.md) y [docs/MOCK_DATA.md](docs/MOCK_DATA.md).

> La lista de trabajo ("Mi lista") y los **ajustes de lectura** se guardan en el dispositivo (`localStorage`, claves `nutri.lista` y `nutri.ajustes`): `nutricio_backend` todavía no tiene `/api/guardados/` (responde 404).

---

## Sesión y seguridad

- **Tokens:** el *access* (15 min) vive solo en memoria; el *refresh* (7 días, de un solo uso) en `sessionStorage` (`nutri.refresh`), así que cada pestaña tiene su sesión y se borra al cerrarla. Si varias peticiones necesitan renovar a la vez, comparten **un único** refresh. Si el refresh falla (caducado, o ya usado por una pestaña duplicada), se va a `/login?next=…&expirada=1` con el aviso *"Tu sesión expiró, vuelve a iniciar sesión"*, sin bucles.
- **Rutas privadas:** `Base.astro` con `privada` comprueba la sesión antes de pintar y, si no hay, manda al login. Es protección de navegación; los datos los protege el backend.
- **Redirección segura:** `?next=` solo acepta rutas internas (`/pacientes/ver?id=12`); un enlace a otro dominio se ignora.
- **Sin HTML inyectado:** todo texto de la API o del usuario (nombres, notas clínicas) se pinta con `textContent`. Un test falla si el código nuevo usa `innerHTML`.
- **Content-Security-Policy** (en `astro.config.mjs`; Astro la escribe en un `<meta>` de cada página al compilar):
  - `script-src 'self'` + hashes SHA-256 que Astro calcula solos para los scripts en línea (tema y protección de rutas).
  - `style-src 'self' https://fonts.googleapis.com` + hashes; `font-src https://fonts.gstatic.com`.
  - `style-src-attr 'unsafe-inline'`: solo atributos `style="…"`, que el catálogo usa para anchos calculados. No permite `<style>` ni scripts.
  - `connect-src 'self'` + el origen de `PUBLIC_API_URL`; `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- **Cabeceras HTTP en Vercel** (`vercel.json`): `Content-Security-Policy: frame-ancestors 'none'` y `X-Frame-Options: DENY` impiden que otra web muestre la app dentro de un marco (*clickjacking*), algo que la CSP del `<meta>` no puede hacer; además `X-Content-Type-Options: nosniff` y `Referrer-Policy: strict-origin-when-cross-origin`. Solo se aplican en Vercel, no en `npm run preview`.
- **Límite de intentos de login:** el backend responde 429 con `Retry-After`; el login nunca reintenta solo.

## Documentación adicional

- [Arquitectura y flujo de datos](docs/ARQUITECTURA.md)
- [Cambios del frontend v1 → v2](docs/CAMBIOS_FRONTEND.md)
- [Vistas y ids del DOM](docs/COMPONENTES.md)
- [Referencia de app.js](docs/APP_JS.md)
- [Variables CSS y estilos](docs/ESTILOS.md)
- [Datos mock y diferencias con el backend](docs/MOCK_DATA.md)
