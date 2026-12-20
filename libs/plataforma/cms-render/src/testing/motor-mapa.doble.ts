import type { Provider } from '@angular/core';
import type { CoordenadasMapa, MapaDibujado, MarcadorMapa, OpcionesMapa } from '../lib/models/mapa';
import { MotorMapaService } from '../lib/services/motor-mapa.service';

/** jsdom no tiene WebGL: guarda lo que el componente pide al motor y deja simular lo que hace el usuario. */
export class MapaDoble implements MapaDibujado {
  centro: CoordenadasMapa;
  zoom: number;
  marcador: MarcadorMapa | null = null;
  destruido = false;

  constructor(private readonly opciones: OpcionesMapa) {
    this.centro = opciones.centro;
    this.zoom = opciones.zoom;
  }

  centrar(centro: CoordenadasMapa): void {
    this.centro = centro;
  }

  fijarZoom(zoom: number): void {
    this.zoom = zoom;
  }

  ponerMarcador(marcador: MarcadorMapa | null): void {
    this.marcador = marcador;
  }

  destruir(): void {
    this.destruido = true;
  }

  hacerClic(coordenadas: CoordenadasMapa): void {
    this.opciones.eventos?.alHacerClic(coordenadas);
  }

  soltarMarcador(coordenadas: CoordenadasMapa): void {
    this.opciones.eventos?.alSoltarMarcador(coordenadas);
  }

  cambiarZoom(zoom: number): void {
    this.opciones.eventos?.alCambiarZoom(zoom);
  }
}

export class MotorMapaDoble {
  opciones: OpcionesMapa | null = null;
  mapa: MapaDoble | null = null;
  /** Simula un navegador sin WebGL o sin acceso a las teselas. */
  falla = false;

  async crear(opciones: OpcionesMapa): Promise<MapaDibujado | null> {
    this.opciones = opciones;
    if (this.falla) {
      opciones.alFallar();
      return null;
    }
    this.mapa = new MapaDoble(opciones);
    return this.mapa;
  }
}

export function proveerMotorMapaDoble(motor: MotorMapaDoble): Provider {
  return { provide: MotorMapaService, useValue: motor };
}
