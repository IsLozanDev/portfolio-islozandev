import { CONTRASTE_MINIMO_AA, contraste, esColorValido } from './contraste.js';
import { MarcaInvalidaError } from './errores.js';

export const TIPOGRAFIAS_SITIO = ['Roboto', 'Inter', 'Lato', 'Montserrat', 'Poppins', 'Merriweather'] as const;
export type TipografiaSitio = (typeof TIPOGRAFIAS_SITIO)[number];

/** El fondo del sitio: el primario se usa en enlaces y títulos sobre él. */
export const FONDO_SITIO = '#ffffff';
const DECIMALES_CONTRASTE = 2;

export interface DatosMarca {
  logoArchivoId: string | null;
  faviconArchivoId: string | null;
  colorPrimario: string;
  colorSecundario: string;
  tipografia: string;
}

export interface AdvertenciaContraste {
  codigo: 'CONTRASTE_INSUFICIENTE';
  campo: 'color_primario';
  color: string;
  contraste: number;
}

/** Logo, favicon, colores y tipografía del sitio (TR-RNF-027). Los colores se guardan en minúsculas. */
export class Marca {
  private constructor(
    readonly logoArchivoId: string | null,
    readonly faviconArchivoId: string | null,
    readonly colorPrimario: string,
    readonly colorSecundario: string,
    readonly tipografia: TipografiaSitio,
  ) {}

  static crear(datos: DatosMarca): Marca {
    return new Marca(
      datos.logoArchivoId,
      datos.faviconArchivoId,
      exigirColor(datos.colorPrimario, 'color primario'),
      exigirColor(datos.colorSecundario, 'color secundario'),
      exigirTipografia(datos.tipografia),
    );
  }
}

/** Esmeralda, como el tema de la plataforma; el primario llega a 5,5:1 contra blanco. */
export const MARCA_POR_DEFECTO = Marca.crear({
  logoArchivoId: null,
  faviconArchivoId: null,
  colorPrimario: '#047857',
  colorSecundario: '#065f46',
  tipografia: 'Roboto',
});

/**
 * TR-RNF-019: advierte si el primario no llega a 4,5:1 contra el fondo blanco. No bloquea el guardado. El secundario
 * no se mira: sobre botones y franjas el render pone texto blanco o negro, y uno de los dos siempre llega.
 */
export function advertenciasDeContraste(marca: Marca): AdvertenciaContraste[] {
  const obtenido = contraste(marca.colorPrimario, FONDO_SITIO);
  if (obtenido >= CONTRASTE_MINIMO_AA) return [];
  return [{ codigo: 'CONTRASTE_INSUFICIENTE', campo: 'color_primario', color: marca.colorPrimario, contraste: redondear(obtenido) }];
}

function exigirColor(color: string, campo: string): string {
  const normalizado = color.toLowerCase();
  if (!esColorValido(normalizado)) throw new MarcaInvalidaError(`el ${campo} va en formato #rrggbb`);
  return normalizado;
}

function exigirTipografia(tipografia: string): TipografiaSitio {
  const elegida = TIPOGRAFIAS_SITIO.find((disponible) => disponible === tipografia);
  if (!elegida) throw new MarcaInvalidaError(`la tipografía va entre ${TIPOGRAFIAS_SITIO.join(', ')}`);
  return elegida;
}

function redondear(valor: number): number {
  const factor = 10 ** DECIMALES_CONTRASTE;
  return Math.round(valor * factor) / factor;
}
