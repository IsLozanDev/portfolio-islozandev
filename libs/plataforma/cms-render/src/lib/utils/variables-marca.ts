import type { MarcaRender } from '../models/marca-sitio';
import { textoLegibleSobre } from './contraste';

/** Fuente genérica detrás de la del cliente, mientras se descarga. */
const FUENTE_RESPALDO = 'sans-serif';

export type VariablesMarca = Readonly<Record<string, string>>;

/** Variables CSS que el contenedor de la página aplica a todos sus bloques. */
export function variablesMarca(marca: MarcaRender): VariablesMarca {
  return {
    '--sitio-color-primario': marca.colorPrimario,
    '--sitio-color-secundario': marca.colorSecundario,
    '--sitio-tipografia': `'${marca.tipografia}', ${FUENTE_RESPALDO}`,
    '--sitio-texto-sobre-primario': textoLegibleSobre(marca.colorPrimario),
    '--sitio-texto-sobre-secundario': textoLegibleSobre(marca.colorSecundario),
  };
}
