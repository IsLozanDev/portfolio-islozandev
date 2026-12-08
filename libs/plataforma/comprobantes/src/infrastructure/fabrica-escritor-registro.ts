import type { FabricaEscritorRegistro } from '../application/ports/escritor-registro-ventas.js';
import { EscritorRegistroVentasTxt } from './sire/escritor-registro-ventas.txt.js';
import { EscritorRegistroVentasXlsx } from './xlsx/escritor-registro-ventas.xlsx.js';

/** El escritor del formato pedido (spec 119). */
export const fabricaEscritorRegistro: FabricaEscritorRegistro = (formato, destino) =>
  formato === 'SIRE_TXT' ? new EscritorRegistroVentasTxt(destino) : new EscritorRegistroVentasXlsx(destino);
