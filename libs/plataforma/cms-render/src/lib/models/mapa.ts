export interface CoordenadasMapa {
  latitud: number;
  longitud: number;
}

export interface MarcadorMapa {
  coordenadas: CoordenadasMapa;
  color: string;
  editable: boolean;
}

/** Lo que el usuario hace sobre un mapa editable. */
export interface EventosMapa {
  alHacerClic: (coordenadas: CoordenadasMapa) => void;
  alSoltarMarcador: (coordenadas: CoordenadasMapa) => void;
  alCambiarZoom: (zoom: number) => void;
}

export interface OpcionesMapa {
  contenedor: HTMLElement;
  urlEstilo: string;
  urlWorker: string;
  centro: CoordenadasMapa;
  zoom: number;
  interactivo: boolean;
  /** Solo en un mapa editable. */
  eventos?: EventosMapa;
  /** Sin WebGL, sin red o con un estilo roto. */
  alFallar: () => void;
}

/** Un mapa ya pintado, sin exponer la librería que lo pinta. */
export interface MapaDibujado {
  /** Centro y zoom van por separado: hacer zoom después de arrastrar no devuelve el mapa al centro anterior. */
  centrar: (centro: CoordenadasMapa) => void;
  fijarZoom: (zoom: number) => void;
  ponerMarcador: (marcador: MarcadorMapa | null) => void;
  destruir: () => void;
}
