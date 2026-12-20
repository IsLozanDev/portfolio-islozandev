import type { CoordenadasMapa } from '../models/mapa';

/** Google Maps arma la ruta hasta el destino desde donde esté el visitante: es una URL, sin API ni clave. */
const URL_RUTA_GOOGLE_MAPS = 'https://www.google.com/maps/dir/?api=1&destination=';

export function enlaceComoLlegar({ latitud, longitud }: CoordenadasMapa): string {
  return `${URL_RUTA_GOOGLE_MAPS}${latitud},${longitud}`;
}
