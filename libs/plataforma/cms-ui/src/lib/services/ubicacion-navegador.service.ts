import { Injectable } from '@angular/core';
import type { CoordenadasMapa } from '@vitrina/plataforma/cms-render';

/**
 * El `timeout` de `getCurrentPosition` empieza a contar recién cuando se concede el permiso: la espera propia cubre
 * también la pregunta del navegador sin contestar.
 */
const ESPERA_UBICACION_MS = 5000;

/** La ubicación de quien edita, o `null` si la niega, falla, vence o el navegador no la ofrece. */
@Injectable({ providedIn: 'root' })
export class UbicacionNavegadorService {
  obtener(): Promise<CoordenadasMapa | null> {
    const geolocalizacion = globalThis.navigator?.geolocation;
    if (!geolocalizacion) return Promise.resolve(null);
    return new Promise((resolver) => {
      const espera = setTimeout(() => resolver(null), ESPERA_UBICACION_MS);
      const terminar = (ubicacion: CoordenadasMapa | null) => {
        clearTimeout(espera);
        resolver(ubicacion);
      };
      geolocalizacion.getCurrentPosition(
        ({ coords }) => terminar({ latitud: coords.latitude, longitud: coords.longitude }),
        () => terminar(null),
        { timeout: ESPERA_UBICACION_MS, enableHighAccuracy: false },
      );
    });
  }
}
