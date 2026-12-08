import type { FormatoRegistro } from './estados-registro.js';
import { nombreArchivoRvie } from './estructura-rvie.js';
import type { Periodo } from './periodo.js';

/** El TXT con el nombre que exige SUNAT (tabla 6 del Anexo 1); el Excel, `registro-ventas-{ruc}-{AAAA-MM}.xlsx`. */
export function nombreArchivoRegistro(formato: FormatoRegistro, ruc: string, periodo: Periodo, conOperaciones: boolean): string {
  if (formato === 'SIRE_TXT') return nombreArchivoRvie(ruc, periodo, conOperaciones);
  return `registro-ventas-${ruc}-${periodo.texto}.xlsx`;
}
