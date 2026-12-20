import { InjectionToken } from '@angular/core';
import type { CoordenadasMapa } from '../models/mapa';

export interface ConfigMapa {
  /** Pasar a teselas propias es cambiar esta URL. */
  urlEstilo: string;
  /** Donde la app copia `maplibre-gl-worker.mjs` (sus `assets`): MapLibre 6 lo carga aparte y el build no lo incluye. */
  urlWorker: string;
  centroPorDefecto: CoordenadasMapa;
  zoomPorDefecto: number;
  zoomConUbicacion: number;
}

const PLAZA_MAYOR_DE_LIMA: CoordenadasMapa = { latitud: -12.0464, longitud: -77.03 };

export const CONFIG_MAPA_POR_DEFECTO: ConfigMapa = {
  urlEstilo: 'https://tiles.openfreemap.org/styles/positron',
  urlWorker: '/maplibre/maplibre-gl-worker.mjs',
  centroPorDefecto: PLAZA_MAYOR_DE_LIMA,
  zoomPorDefecto: 12,
  zoomConUbicacion: 16,
};

export const CONFIG_MAPA = new InjectionToken<ConfigMapa>('CONFIG_MAPA', {
  providedIn: 'root',
  factory: () => CONFIG_MAPA_POR_DEFECTO,
});
