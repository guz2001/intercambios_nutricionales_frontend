/**
 * grafica-imc.ts — Línea de evolución del IMC de un paciente (SVG, sin librerías).
 *
 * Decisiones de diseño:
 *  - Una sola serie → sin leyenda; el título de la sección la nombra.
 *  - Eje X proporcional al tiempo (no "una valoración = un paso"): así se ve
 *    si entre dos controles pasaron 2 semanas o 6 meses.
 *  - Eje Y ajustado a los datos (no empieza en 0): en IMC importan los cambios
 *    de pocas décimas.
 *  - Línea de 2 px, puntos de 8 px con anillo del color de fondo, rejilla tenue,
 *    etiqueta directa solo en el último valor.
 *  - Al pasar el ratón o el dedo: línea vertical y recuadro con fecha e IMC.
 *  - Accesible: el SVG es role="img" con un resumen en texto; los datos
 *    completos están en la tabla de valoraciones justo debajo.
 * Todo el texto se crea con textContent (nunca innerHTML).
 */
import { formatoFecha, formatoNumero, type PuntoImc } from './pacientes';

const NS = 'http://www.w3.org/2000/svg';
const ALTO = 200;
const MARGEN = { arriba: 16, derecha: 56, abajo: 28, izquierda: 40 };

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const nodo = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) nodo.setAttribute(k, String(v));
  return nodo;
}

/** 'AAAA-MM-DD' → número de días (para un eje X proporcional al tiempo). */
function dia(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 86_400_000;
}

/** Marcas "redondas" del eje Y (paso de 1, 2 o 5) entre min y max. */
export function marcasEje(min: number, max: number, cuantas = 4): number[] {
  const bruto = (max - min) / cuantas || 1;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 5, 10].map((f) => f * potencia).find((p) => p >= bruto) ?? bruto;
  const marcas: number[] = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-9; v += paso) marcas.push(Math.round(v * 100) / 100);
  return marcas;
}

export function resumenTexto(puntos: PuntoImc[]): string {
  const primero = puntos[0];
  const ultimo = puntos[puntos.length - 1];
  return (
    `Evolución del IMC en ${puntos.length} valoraciones: de ${formatoNumero(primero.imc, 2)} ` +
    `el ${formatoFecha(primero.fecha)} a ${formatoNumero(ultimo.imc, 2)} el ${formatoFecha(ultimo.fecha)}.`
  );
}

/**
 * Pinta la gráfica en `contenedor` (y la repinta si cambia de ancho).
 * Con menos de 2 puntos muestra un texto en su lugar.
 */
export function pintarGraficaImc(contenedor: HTMLElement, puntos: PuntoImc[]): void {
  (contenedor as HTMLElement & { _observador?: ResizeObserver })._observador?.disconnect();

  if (puntos.length < 2) {
    const p = document.createElement('p');
    p.className = 'sub grafica-vacia';
    p.textContent =
      puntos.length === 1
        ? 'Con otra valoración que tenga peso y talla verás aquí la evolución del IMC.'
        : 'Registra peso y talla en las valoraciones para ver la evolución del IMC.';
    contenedor.replaceChildren(p);
    return;
  }

  const dibujar = () => {
    const ancho = Math.max(280, contenedor.clientWidth);
    contenedor.replaceChildren(construir(puntos, ancho));
  };
  dibujar();

  let anchoPrevio = contenedor.clientWidth;
  const observador = new ResizeObserver(() => {
    if (Math.abs(contenedor.clientWidth - anchoPrevio) < 2) return;
    anchoPrevio = contenedor.clientWidth;
    dibujar();
  });
  observador.observe(contenedor);
  (contenedor as HTMLElement & { _observador?: ResizeObserver })._observador = observador;
}

function construir(puntos: PuntoImc[], ancho: number): HTMLElement {
  const imcs = puntos.map((p) => p.imc);
  const minDato = Math.min(...imcs);
  const maxDato = Math.max(...imcs);
  const holgura = Math.max(0.5, (maxDato - minDato) * 0.15);
  const marcas = marcasEje(minDato - holgura, maxDato + holgura);
  const yMin = Math.min(marcas[0], minDato - holgura);
  const yMax = Math.max(marcas[marcas.length - 1], maxDato + holgura);

  const dias = puntos.map((p) => dia(p.fecha));
  const xMin = dias[0];
  const xMax = dias[dias.length - 1];
  const plotAncho = ancho - MARGEN.izquierda - MARGEN.derecha;
  const plotAlto = ALTO - MARGEN.arriba - MARGEN.abajo;

  const x = (d: number) => MARGEN.izquierda + (xMax === xMin ? plotAncho / 2 : ((d - xMin) / (xMax - xMin)) * plotAncho);
  const y = (v: number) => MARGEN.arriba + (1 - (v - yMin) / (yMax - yMin)) * plotAlto;
  // Dos valoraciones el mismo día: se separan un poco para que no se tapen
  const xs = dias.map((d, i) => x(d) + (i > 0 && d === dias[i - 1] ? 6 : 0));

  const raiz = svg('svg', { width: ancho, height: ALTO, viewBox: `0 0 ${ancho} ${ALTO}`, class: 'grafica-svg' });
  raiz.setAttribute('role', 'img');
  raiz.setAttribute('aria-label', resumenTexto(puntos));

  // Rejilla y eje Y (tenues)
  for (const m of marcas) {
    if (m < yMin || m > yMax) continue;
    raiz.append(svg('line', { x1: MARGEN.izquierda, x2: ancho - MARGEN.derecha, y1: y(m), y2: y(m), class: 'grafica-rejilla' }));
    const etiqueta = svg('text', { x: MARGEN.izquierda - 8, y: y(m), class: 'grafica-eje', 'text-anchor': 'end', 'dominant-baseline': 'middle' });
    etiqueta.textContent = formatoNumero(m, 1);
    raiz.append(etiqueta);
  }

  // Eje X: solo primera y última fecha (evita etiquetas encimadas)
  const fechaIni = svg('text', { x: xs[0], y: ALTO - 8, class: 'grafica-eje', 'text-anchor': 'start' });
  fechaIni.textContent = formatoFecha(puntos[0].fecha);
  const fechaFin = svg('text', { x: xs[xs.length - 1], y: ALTO - 8, class: 'grafica-eje', 'text-anchor': 'end' });
  fechaFin.textContent = formatoFecha(puntos[puntos.length - 1].fecha);
  raiz.append(fechaIni, fechaFin);

  // Línea y puntos
  raiz.append(svg('polyline', { points: puntos.map((p, i) => `${xs[i]},${y(p.imc)}`).join(' '), class: 'grafica-linea' }));
  puntos.forEach((p, i) => raiz.append(svg('circle', { cx: xs[i], cy: y(p.imc), r: 4, class: 'grafica-punto' })));

  // Etiqueta directa del último valor
  const ultimo = puntos[puntos.length - 1];
  const etiquetaFinal = svg('text', { x: xs[xs.length - 1] + 10, y: y(ultimo.imc), class: 'grafica-valor', 'dominant-baseline': 'middle' });
  etiquetaFinal.textContent = formatoNumero(ultimo.imc, 1);
  raiz.append(etiquetaFinal);

  // Capa de interacción: línea vertical + recuadro con el punto más cercano
  const guia = svg('line', { y1: MARGEN.arriba, y2: ALTO - MARGEN.abajo, class: 'grafica-guia', visibility: 'hidden' });
  const resaltado = svg('circle', { r: 6, class: 'grafica-punto grafica-punto-activo', visibility: 'hidden' });
  const zona = svg('rect', { x: 0, y: 0, width: ancho, height: ALTO, fill: 'transparent' });
  raiz.append(guia, resaltado, zona);

  const envoltorio = document.createElement('div');
  envoltorio.className = 'grafica';
  const tooltip = document.createElement('div');
  tooltip.className = 'grafica-tooltip';
  tooltip.hidden = true;
  tooltip.setAttribute('aria-hidden', 'true'); // la misma información está en la tabla
  const tFecha = document.createElement('span');
  const tValor = document.createElement('strong');
  tooltip.append(tFecha, tValor);
  envoltorio.append(raiz, tooltip);

  const mostrar = (evento: PointerEvent) => {
    const caja = raiz.getBoundingClientRect();
    const px = evento.clientX - caja.left;
    let i = 0;
    xs.forEach((xi, j) => {
      if (Math.abs(xi - px) < Math.abs(xs[i] - px)) i = j;
    });
    const p = puntos[i];
    guia.setAttribute('x1', String(xs[i]));
    guia.setAttribute('x2', String(xs[i]));
    resaltado.setAttribute('cx', String(xs[i]));
    resaltado.setAttribute('cy', String(y(p.imc)));
    guia.setAttribute('visibility', 'visible');
    resaltado.setAttribute('visibility', 'visible');

    tFecha.textContent = formatoFecha(p.fecha);
    const cambio = p.cambio === null ? '' : ` (${p.cambio > 0 ? '+' : p.cambio < 0 ? '−' : '±'}${formatoNumero(Math.abs(p.cambio), 2)})`;
    tValor.textContent = `IMC ${formatoNumero(p.imc, 2)}${cambio}`;
    tooltip.hidden = false;
    const izquierda = Math.min(Math.max(xs[i] - tooltip.offsetWidth / 2, 0), ancho - tooltip.offsetWidth);
    tooltip.style.left = `${izquierda}px`;
    tooltip.style.top = `${Math.max(0, y(p.imc) - tooltip.offsetHeight - 12)}px`;
  };
  const ocultar = () => {
    tooltip.hidden = true;
    guia.setAttribute('visibility', 'hidden');
    resaltado.setAttribute('visibility', 'hidden');
  };
  zona.addEventListener('pointermove', mostrar);
  zona.addEventListener('pointerdown', mostrar);
  zona.addEventListener('pointerleave', ocultar);

  return envoltorio;
}
