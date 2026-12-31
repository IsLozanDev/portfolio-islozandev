/** Los que se crean desde la administración de series. */
export const TIPOS_ADMINISTRABLES = [
  'BOLETA',
  'FACTURA',
  'NOTA_CREDITO',
  'NOTA_DEBITO',
  'TICKET',
  'KARDEX',
  'EXPEDIENTE',
  'HC',
  'ESCRITURA',
] as const;
/** Los crea el producto, uno por sucursal (spec SP-13): la administración solo los activa y desactiva. */
export const TIPOS_INTERNOS = ['PEDIDO', 'ORDEN_COMPRA'] as const;
export const TIPOS_DOCUMENTO = [...TIPOS_ADMINISTRABLES, ...TIPOS_INTERNOS] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const REINICIOS = ['NUNCA', 'ANUAL', 'DIARIO'] as const;
export type Reinicio = (typeof REINICIOS)[number];

/** Comprobantes electrónicos SUNAT (TR-RN-017). */
export const TIPOS_COMPROBANTE: readonly TipoDocumento[] = ['BOLETA', 'FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO'];
export const DIGITOS_COMPROBANTE = 8;
export const DIGITOS_POR_DEFECTO = 8;
export const DIGITOS_MINIMOS = 1;
export const DIGITOS_MAXIMOS = 10;

export const esComprobante = (tipo: TipoDocumento): boolean => TIPOS_COMPROBANTE.includes(tipo);
export const esInterno = (tipo: TipoDocumento): boolean => (TIPOS_INTERNOS as readonly TipoDocumento[]).includes(tipo);
