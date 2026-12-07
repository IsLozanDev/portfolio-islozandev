/**
 * Cómo arma sus líneas cada tipo de nota de crédito (spec 58b). Los códigos y nombres repiten el cat. 09 del back
 * (`domain/nota/tipo-nota.ts` del 54): el front no importa su dominio.
 */
export type FormaNotaCredito = 'TOTAL' | 'DEVOLUCION' | 'DESCUENTO' | 'CORRECCION' | 'LIBRE';

export const TIPOS_NOTA_CREDITO = [
  { codigo: '01', nombre: 'Anulación de la operación', forma: 'TOTAL' },
  { codigo: '02', nombre: 'Anulación por error en el RUC', forma: 'TOTAL' },
  { codigo: '03', nombre: 'Corrección por error en la descripción', forma: 'CORRECCION' },
  { codigo: '04', nombre: 'Descuento global', forma: 'LIBRE' },
  { codigo: '05', nombre: 'Descuento por ítem', forma: 'DESCUENTO' },
  { codigo: '06', nombre: 'Devolución total', forma: 'TOTAL' },
  { codigo: '07', nombre: 'Devolución por ítem', forma: 'DEVOLUCION' },
  { codigo: '09', nombre: 'Disminución en el valor', forma: 'LIBRE' },
] as const satisfies readonly { codigo: string; nombre: string; forma: FormaNotaCredito }[];

export type TipoNotaCredito = (typeof TIPOS_NOTA_CREDITO)[number];
export type CodigoTipoNotaCredito = TipoNotaCredito['codigo'];

export const TIPO_NOTA_POR_DEFECTO: CodigoTipoNotaCredito = '07';
/** La que ofrece el aviso de plazo de baja vencido (spec 58). */
export const TIPO_NOTA_ANULACION: CodigoTipoNotaCredito = '01';
export const LARGO_MINIMO_MOTIVO_NOTA = 5;
export const LARGO_MAXIMO_MOTIVO_NOTA = 250;
/** Cat. 03: servicio, para la línea libre de las NC 04 y 09. */
export const UNIDAD_LINEA_LIBRE = 'ZZ';
/** Cat. 07: la única afectación que lleva IGV en la vista previa. */
export const AFECTACION_GRAVADA = '10';

/** Lo que el usuario eligió de una línea del origen; cada forma usa su campo. */
export interface LineaMarcada {
  orden: number;
  /** DEVOLUCION: de 1 a la cantidad del origen. */
  cantidad: number;
  /** DESCUENTO: sin IGV, tal como se escribió (`40,00`). */
  descuento: string;
  /** CORRECCION. */
  descripcion: string;
}

/** La línea de las NC 04 y 09. */
export interface LineaLibre {
  descripcion: string;
  /** Sin IGV, tal como se escribió. */
  monto: string;
  afectacionIgv: string;
}

/** Lo editado en el panel. */
export interface EdicionNotaCredito {
  tipoNota: CodigoTipoNotaCredito;
  motivo: string;
  marcadas: readonly LineaMarcada[];
  libre: LineaLibre;
  /** Solo después de un 422 SERIE_AMBIGUA. */
  serie: string | null;
}

export interface LineaNotaCredito {
  codigo: string | null;
  descripcion: string;
  unidad: string;
  cantidad: string;
  valorUnitario: string;
  afectacionIgv: string;
}

export interface SolicitudNotaCredito {
  tipoNota: CodigoTipoNotaCredito;
  motivo: string;
  serie: string | null;
  /** null en las NC 01, 02 y 06: el back copia las del origen. */
  lineas: LineaNotaCredito[] | null;
}

/** Cuerpo de `POST /v1/fe/comprobantes/{id}/notas-credito` (spec 54). */
export interface CuerpoNotaCredito {
  tipo_nota: string;
  motivo: string;
  serie?: string;
  lineas?: {
    codigo?: string;
    descripcion: string;
    unidad: string;
    cantidad: string;
    valor_unitario: string;
    afectacion_igv: string;
  }[];
}

/** `ComprobanteEmitidoDto` del back, con lo que usa el panel. */
export interface NotaCreditoEmitidaRespuesta {
  comprobante_id: string;
  numero_formateado: string;
}

export interface NotaCreditoEmitida {
  comprobanteId: string;
  /** `FC01-00000012`. */
  numero: string;
}

export function aCuerpoNotaCredito(solicitud: SolicitudNotaCredito): CuerpoNotaCredito {
  return {
    tipo_nota: solicitud.tipoNota,
    motivo: solicitud.motivo.trim(),
    ...(solicitud.serie !== null && { serie: solicitud.serie }),
    ...(solicitud.lineas !== null && {
      lineas: solicitud.lineas.map((linea) => ({
        ...(linea.codigo !== null && { codigo: linea.codigo }),
        descripcion: linea.descripcion,
        unidad: linea.unidad,
        cantidad: linea.cantidad,
        valor_unitario: linea.valorUnitario,
        afectacion_igv: linea.afectacionIgv,
      })),
    }),
  };
}

export function aNotaCreditoEmitida(respuesta: NotaCreditoEmitidaRespuesta): NotaCreditoEmitida {
  return { comprobanteId: respuesta.comprobante_id, numero: respuesta.numero_formateado };
}
