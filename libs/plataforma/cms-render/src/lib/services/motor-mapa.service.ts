import { Injectable } from '@angular/core';
import type { Map as MapaLibre, Marker as MarcadorLibre } from 'maplibre-gl';
import type { CoordenadasMapa, EventosMapa, MapaDibujado, MarcadorMapa, OpcionesMapa } from '../models/mapa';

type LibreriaMapa = typeof import('maplibre-gl');

/** El sitio es en español: los avisos de los gestos y las etiquetas que MapLibre trae en inglés. */
const TEXTOS_MAPA: Record<string, string> = {
  'Map.Title': 'Mapa',
  'Marker.Title': 'Marcador del local',
  'AttributionControl.ToggleAttribution': 'Mostrar u ocultar la atribución',
  'AttributionControl.MapFeedback': 'Comentarios sobre el mapa',
  'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + rueda del ratón para acercar o alejar el mapa',
  'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + rueda del ratón para acercar o alejar el mapa',
  'CooperativeGesturesHandler.MobileHelpText': 'Use dos dedos para mover el mapa',
};

/** Diferencias menores no merecen mover la cámara: evita saltos al devolver el valor que el propio mapa emitió. */
const TOLERANCIA_CENTRO = 1e-6;

const aCoordenadas = ({ lat, lng }: { lat: number; lng: number }): CoordenadasMapa => ({ latitud: lat, longitud: lng });
const aLngLat = ({ latitud, longitud }: CoordenadasMapa): [number, number] => [longitud, latitud];

/** Único punto de contacto con `maplibre-gl`, cargada con `import()` la primera vez que se pinta un mapa. */
@Injectable({ providedIn: 'root' })
export class MotorMapaService {
  /** Ante cualquier falla avisa por `alFallar` y devuelve `null`: el bloque sigue útil sin mapa. */
  async crear(opciones: OpcionesMapa): Promise<MapaDibujado | null> {
    try {
      const libreria = await import('maplibre-gl');
      libreria.setWorkerUrl(urlConVersion(opciones.urlWorker, libreria.getVersion()));
      return new MapaMapLibre(libreria, opciones);
    } catch (error) {
      avisarFalla(error);
      opciones.alFallar();
      return null;
    }
  }
}

/** La versión en la URL evita que el navegador sirva un worker guardado de otra versión de la librería. */
function urlConVersion(urlWorker: string, version: string): string {
  const url = new URL(urlWorker, document.baseURI);
  url.searchParams.set('v', version);
  return url.href;
}

function avisarFalla(error: unknown): void {
  const detalle = error instanceof Error ? error.message : String(error);
  console.warn(`No se pudo pintar el mapa: ${detalle}`);
}

class MapaMapLibre implements MapaDibujado {
  private readonly mapa: MapaLibre;
  private marcador: MarcadorLibre | null = null;
  private marcadorActual: MarcadorMapa | null = null;

  constructor(
    private readonly libreria: LibreriaMapa,
    private readonly opciones: OpcionesMapa,
  ) {
    this.mapa = new libreria.Map({
      container: opciones.contenedor,
      style: opciones.urlEstilo,
      center: aLngLat(opciones.centro),
      zoom: opciones.zoom,
      interactive: opciones.interactivo,
      cooperativeGestures: true,
      attributionControl: { compact: true },
      locale: TEXTOS_MAPA,
    });
    this.avisarFallaDeCarga();
    if (opciones.eventos) this.escucharEventos(opciones.eventos);
  }

  centrar(centro: CoordenadasMapa): void {
    if (this.estaCentradoEn(centro)) return;
    this.mapa.jumpTo({ center: aLngLat(centro) });
  }

  /** El zoom guardado es entero: si el mapa ya redondea a ese valor, no se mueve. */
  fijarZoom(zoom: number): void {
    if (Math.round(this.mapa.getZoom()) === zoom) return;
    this.mapa.jumpTo({ zoom });
  }

  ponerMarcador(marcador: MarcadorMapa | null): void {
    if (!marcador) {
      this.quitarMarcador();
      return;
    }
    if (!this.marcador || this.cambioDeAspecto(marcador)) this.crearMarcador(marcador);
    this.marcador?.setLngLat(aLngLat(marcador.coordenadas));
    this.marcadorActual = marcador;
  }

  destruir(): void {
    this.mapa.remove();
  }

  /** Una falla antes de `load` (estilo, red) deja el mapa vacío; después son teselas sueltas y el mapa sigue sirviendo. */
  private avisarFallaDeCarga(): void {
    let cargado = false;
    this.mapa.once('load', () => (cargado = true));
    this.mapa.on('error', ({ error }) => {
      if (cargado) return;
      cargado = true;
      avisarFalla(error);
      this.opciones.alFallar();
    });
  }

  private escucharEventos(eventos: EventosMapa): void {
    this.mapa.on('click', ({ lngLat }) => eventos.alHacerClic(aCoordenadas(lngLat)));
    this.mapa.on('zoomend', () => eventos.alCambiarZoom(this.mapa.getZoom()));
  }

  private estaCentradoEn(centro: CoordenadasMapa): boolean {
    const actual = aCoordenadas(this.mapa.getCenter());
    return Math.abs(actual.latitud - centro.latitud) < TOLERANCIA_CENTRO && Math.abs(actual.longitud - centro.longitud) < TOLERANCIA_CENTRO;
  }

  /** El color del marcador por defecto no cambia después de creado. */
  private cambioDeAspecto(marcador: MarcadorMapa): boolean {
    return marcador.color !== this.marcadorActual?.color || marcador.editable !== this.marcadorActual?.editable;
  }

  private crearMarcador({ color, editable }: MarcadorMapa): void {
    this.quitarMarcador();
    const marcador = new this.libreria.Marker({ color, draggable: editable });
    const eventos = this.opciones.eventos;
    if (editable && eventos) marcador.on('dragend', () => eventos.alSoltarMarcador(aCoordenadas(marcador.getLngLat())));
    this.marcador = marcador.setLngLat(this.mapa.getCenter()).addTo(this.mapa);
  }

  private quitarMarcador(): void {
    this.marcador?.remove();
    this.marcador = null;
    this.marcadorActual = null;
  }
}
