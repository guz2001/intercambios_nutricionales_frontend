# NutriConsulta — Frontend

Interfaz web **mobile-first** para consultar la composición nutricional de alimentos, diseñada para nutricionistas. Permite buscar por nombre, filtrar por población y grupo alimentario, calcular valores según la cantidad que va a comer el paciente, comparar dos alimentos, armar una lista de trabajo con totales e imprimirla en PDF. Incluye modo oscuro y tamaño de letra ajustable.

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

> Agrega capturas en `docs/screenshots/` y enlázalas aquí.

---

## Stack tecnológico

| Herramienta | Versión | Rol |
|---|---|---|
| [Astro](https://astro.build) | 7.x | Framework de componentes y build |
| JavaScript vanilla | ES2020+ | Lógica de interacción en el cliente |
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
│   ├── pages/
│   │   └── index.astro        # Única página: 5 vistas, barra de navegación, hoja de impresión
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
├── astro.config.mjs           # Proxy /api → nutricio_backend (dev) y allowedHosts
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
npm run preview     # Previsualiza el build en localhost
```

---

## Cómo conectar el backend Django

Por defecto la app **usa `nutricio_backend`**; no hay que editar código.

### Variables de entorno (copia `.env.example` a `.env`)

| Variable | Uso | Por defecto |
|---|---|---|
| `PUBLIC_USE_MOCK` | `true` = datos locales (sin backend) | `false` |
| `PUBLIC_API_URL` | Producción: URL base del API **con barra final**, p. ej. `https://api.midominio.com/api/` | `/api/` |
| `BACKEND_URL` | Solo desarrollo: destino del proxy `/api` | `http://127.0.0.1:8000` |

En desarrollo, `astro.config.mjs` reenvía `/api/*` a `BACKEND_URL`, así que no hace falta configurar CORS.

### Endpoints consumidos

`GET /api/alimentos/?q=&grupo_id=&poblacion=&page=` · `GET /api/alimentos/:id/` · `GET /api/grupos/?poblacion=`.

Las listas vienen paginadas de 20 en 20; el botón **"Ver más alimentos"** pide la página siguiente.

Detalle del contrato, convenciones y pendientes: [docs/CAMBIOS_FRONTEND.md](docs/CAMBIOS_FRONTEND.md) y [docs/MOCK_DATA.md](docs/MOCK_DATA.md).

> La lista de trabajo ("Mi lista") y los **ajustes de lectura** se guardan en el dispositivo (`localStorage`, claves `nutri.lista` y `nutri.ajustes`): `nutricio_backend` todavía no tiene `/api/guardados/` (responde 404).

## Documentación adicional

- [Arquitectura y flujo de datos](docs/ARQUITECTURA.md)
- [Cambios del frontend v1 → v2](docs/CAMBIOS_FRONTEND.md)
- [Vistas y ids del DOM](docs/COMPONENTES.md)
- [Referencia de app.js](docs/APP_JS.md)
- [Variables CSS y estilos](docs/ESTILOS.md)
- [Datos mock y diferencias con el backend](docs/MOCK_DATA.md)
