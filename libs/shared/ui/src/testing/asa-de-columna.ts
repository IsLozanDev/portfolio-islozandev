const ID_PUNTERO = 1;
const BOTON_PRINCIPAL = 0;

export interface AnchosSimulados {
  /** Lo que mide el encabezado mientras no tiene un ancho en línea. */
  visible: number;
  /** Lo que mide con la tabla a `max-content`, como al autoajustar. */
  contenido: number;
}

/**
 * jsdom no maqueta: el encabezado mide el ancho que tiene en línea, o `visible` si no tiene, y `contenido` mientras la
 * tabla está a `max-content`. El asa recibe una captura del puntero de mentira, que jsdom tampoco implementa.
 */
export function prepararAsaDeColumna(encabezado: HTMLElement, anchos: AnchosSimulados): HTMLElement {
  const tabla = encabezado.closest('table');
  const asa = encabezado.querySelector<HTMLElement>('[role=separator]');
  if (!tabla || !asa) throw new Error('El encabezado no tiene asa de columna dentro de una tabla.');

  encabezado.getBoundingClientRect = () => ({ width: anchoSimulado(encabezado, tabla, anchos) }) as DOMRect;
  asa.setPointerCapture = vi.fn();
  return asa;
}

export function eventoDePuntero(tipo: string, clientX: number, opciones: PointerEventInit = {}): PointerEvent {
  return new PointerEvent(tipo, { bubbles: true, cancelable: true, pointerId: ID_PUNTERO, button: BOTON_PRINCIPAL, clientX, ...opciones });
}

/** Como el navegador: presionar, mover, soltar y el clic que llega al final. */
export function arrastrarAsa(asa: HTMLElement, desdeX: number, hastaX: number): void {
  asa.dispatchEvent(eventoDePuntero('pointerdown', desdeX));
  asa.dispatchEvent(eventoDePuntero('pointermove', hastaX));
  asa.dispatchEvent(eventoDePuntero('pointerup', hastaX));
  asa.click();
}

export function presionarTecla(elemento: HTMLElement, key: string, keyCode = 0): KeyboardEvent {
  const evento = new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true });
  elemento.dispatchEvent(evento);
  return evento;
}

function anchoSimulado(encabezado: HTMLElement, tabla: HTMLTableElement, anchos: AnchosSimulados): number {
  if (tabla.style.width === 'max-content') return anchos.contenido;
  return parseFloat(encabezado.style.width) || anchos.visible;
}
