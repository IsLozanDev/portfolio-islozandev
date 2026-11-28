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

export const MENSAJES_SERIES = {
  titulo: 'Series',
  subtitulo: 'Series de numeración de comprobantes electrónicos y de otros documentos de cada empresa.',
  buscar: 'Buscar serie',
  sinSeries: 'Aún no hay series',
  sinCoincidencias: 'Ninguna serie coincide con los filtros',
  activa: 'Activa',
  inactiva: 'Inactiva',
  separadorAmbito: ' · ',
} as const;

export const MENSAJES_ESTADO_SERIE = {
  ver: 'Ver',
  acciones: 'Acciones',
  activar: 'Activar',
  inactivar: 'Inactivar',
  tituloInactivar: (codigo: string) => `¿Inactivar la serie ${codigo}?`,
  textoInactivarComprobante: 'La caja no podrá emitir comprobantes con esta serie hasta que la actives.',
  activada: (codigo: string) => `Serie ${codigo} activada`,
  inactivada: (codigo: string) => `Serie ${codigo} inactivada`,
  sinAlcance: 'No tienes alcance sobre la sucursal de esta serie',
  noExiste: 'La serie ya no existe',
} as const;

export const MENSAJES_DETALLE_SERIE = {
  cerrar: 'Cerrar',
  cargando: 'Cargando serie…',
  titulo: (codigo: string, tipo: string) => `${codigo} · ${tipo}`,
  ambito: 'Ámbito',
  empresa: 'Empresa',
  sucursal: 'Sucursal',
  unidad: 'Unidad',
  configuracion: 'Configuración',
  digitos: 'Dígitos',
  reinicio: 'Reinicio',
  periodo: 'Periodo',
  numeracion: 'Numeración',
  ultimoNumero: 'Último número',
  siguiente: 'Siguiente',
  estado: 'Estado',
  creado: 'Creado',
  modificado: 'Modificado',
  sinDato: '—',
} as const;

export const FILTROS_SERIES = {
  empresa: 'Empresa',
  sucursal: 'Sucursal',
  grupo: 'Grupo',
  tipo: 'Tipo',
  estado: 'Estado',
} as const;

export const COLUMNAS_SERIES = {
  serie: 'Serie',
  tipo: 'Tipo',
  ambito: 'Ámbito',
  digitos: 'Dígitos',
  reinicio: 'Reinicio',
  ultimoNumero: 'Último número',
  siguiente: 'Siguiente',
  estado: 'Estado',
} as const;

/** Mismos textos que `Serie.crear` del spec 10: el 400 del servidor dice lo mismo. */
export const ERRORES_SERIE = {
  formatoGeneral: 'La serie debe tener de 1 a 10 letras mayúsculas o dígitos',
  factura: 'Las series de factura deben iniciar con F y tener 4 caracteres',
  boleta: 'Las series de boleta deben iniciar con B y tener 4 caracteres',
  notas: 'Las series de notas deben iniciar con F o B y tener 4 caracteres',
  ultimoNumeroNoCabe: (digitos: number) => `El último número no cabe en ${digitos} dígitos`,
} as const;
