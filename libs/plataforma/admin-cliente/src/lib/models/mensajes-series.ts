import type { GrupoSerie, ReinicioSerie, TipoSerie } from './serie';

/** Textos de series y correlativos en admin (TR-RF-035, spec 60), en español de Perú. */
export const ETIQUETAS_TIPO_SERIE: Readonly<Record<TipoSerie, string>> = {
  BOLETA: 'Boleta',
  FACTURA: 'Factura',
  NOTA_CREDITO: 'Nota de crédito',
  NOTA_DEBITO: 'Nota de débito',
  TICKET: 'Ticket',
  KARDEX: 'Kárdex',
  EXPEDIENTE: 'Expediente',
  HC: 'Historia clínica',
  ESCRITURA: 'Escritura',
};

export const ETIQUETAS_REINICIO_SERIE: Readonly<Record<ReinicioSerie, string>> = {
  NUNCA: 'Nunca',
  ANUAL: 'Anual',
  DIARIO: 'Diario',
};

export const ETIQUETAS_GRUPO_SERIE: Readonly<Record<GrupoSerie, string>> = {
  COMPROBANTES: 'Comprobantes electrónicos',
  OTROS: 'Otros',
};

/** Mismos textos que `Serie.crear` del spec 10: el 400 del servidor dice lo mismo. */
export const ERRORES_SERIE = {
  formatoGeneral: 'La serie debe tener de 1 a 10 letras mayúsculas o dígitos',
  factura: 'Las series de factura deben iniciar con F y tener 4 caracteres',
  boleta: 'Las series de boleta deben iniciar con B y tener 4 caracteres',
  notas: 'Las series de notas deben iniciar con F o B y tener 4 caracteres',
  ultimoNumeroNoCabe: (digitos: number) => `El último número no cabe en ${digitos} dígitos`,
} as const;
