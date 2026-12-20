import { MAXIMO_RESULTADOS, type Geocodificador, type LugarEncontrado } from '../../application/ports/geocodificador.js';
import { GeocodificacionNoDisponibleError } from '../../domain/errores.js';

export const URL_NOMINATIM_PUBLICO = 'https://nominatim.openstreetmap.org';
const ESPERA_PROVEEDOR_MS = 5_000;
const IDIOMA_RESULTADOS = 'es';
const FACTOR_SEIS_DECIMALES = 1_000_000;
const BARRAS_FINALES = /\/+$/;

export interface OpcionesNominatim {
  /** Correo o URL de contacto que exige la política de uso de Nominatim. */
  contacto: string;
  urlBase?: string;
  /** Para las pruebas. */
  fetch?: typeof fetch;
}

interface LugarNominatim {
  display_name: string;
  lat: string;
  lon: string;
}

const redondearCoordenada = (valor: number) => Math.round(valor * FACTOR_SEIS_DECIMALES) / FACTOR_SEIS_DECIMALES;

/** `GET /search` de Nominatim. El turno y la caché los pone el caso de uso: este adaptador solo hace el pedido. */
export class GeocodificadorNominatim implements Geocodificador {
  private readonly urlBase: string;
  private readonly agenteUsuario: string;
  private readonly pedir: typeof fetch;

  constructor({ contacto, urlBase = URL_NOMINATIM_PUBLICO, fetch: pedir = fetch }: OpcionesNominatim) {
    this.urlBase = urlBase.replace(BARRAS_FINALES, '');
    this.agenteUsuario = `Vitrina-CMS/1.0 (+${contacto})`;
    this.pedir = pedir;
  }

  async buscar(direccion: string, pais: string): Promise<LugarEncontrado[]> {
    const lugares = await this.pedirLugares(this.urlDeBusqueda(direccion, pais));
    return lugares.slice(0, MAXIMO_RESULTADOS).map(aLugarEncontrado);
  }

  private urlDeBusqueda(direccion: string, pais: string): URL {
    const url = new URL(`${this.urlBase}/search`);
    url.search = new URLSearchParams({
      q: direccion,
      format: 'jsonv2',
      limit: String(MAXIMO_RESULTADOS),
      countrycodes: pais,
      'accept-language': IDIOMA_RESULTADOS,
    }).toString();
    return url;
  }

  /** Red caída, tiempo agotado, estado no 2xx o un cuerpo que no es la lista esperada: todo es «no disponible». */
  private async pedirLugares(url: URL): Promise<LugarNominatim[]> {
    try {
      const respuesta = await this.pedir(url, {
        headers: { 'User-Agent': this.agenteUsuario, Accept: 'application/json' },
        signal: AbortSignal.timeout(ESPERA_PROVEEDOR_MS),
      });
      if (!respuesta.ok) throw new GeocodificacionNoDisponibleError();
      const cuerpo: unknown = await respuesta.json();
      if (!Array.isArray(cuerpo)) throw new GeocodificacionNoDisponibleError();
      return cuerpo as LugarNominatim[];
    } catch (error) {
      if (error instanceof GeocodificacionNoDisponibleError) throw error;
      throw new GeocodificacionNoDisponibleError();
    }
  }
}

function aLugarEncontrado(lugar: LugarNominatim): LugarEncontrado {
  return { nombre: lugar.display_name, latitud: redondearCoordenada(Number(lugar.lat)), longitud: redondearCoordenada(Number(lugar.lon)) };
}
