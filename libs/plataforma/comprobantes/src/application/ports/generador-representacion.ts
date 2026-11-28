import type { FormatoRepresentacion } from '../../domain/representacion/formato-representacion.js';
import type { RepresentacionImpresa } from '../../domain/representacion/representacion-impresa.js';

export interface GeneradorRepresentacion {
  /** PDF en memoria. A4 en página A4; TICKET80 a 80 mm de ancho con alto según el contenido. */
  generar(representacion: RepresentacionImpresa, formato: FormatoRepresentacion): Promise<Uint8Array>;
}
