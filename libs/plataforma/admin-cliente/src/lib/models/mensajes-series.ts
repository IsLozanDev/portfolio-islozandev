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
  PEDIDO: 'Pedido',
  ORDEN_COMPRA: 'Orden de compra',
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

export const MENSAJES_ALTA_SERIE = {
  nuevaSerie: 'Nueva serie',
  titulo: 'Nueva serie',
  empresa: 'Empresa',
  tipo: 'Tipo de documento',
  serie: 'Serie',
  sucursal: 'Sucursal',
  sucursalOpcional: 'Sucursal (opcional)',
  sinSucursal: 'Sin sucursal (de la empresa)',
  unidad: 'Unidad (opcional)',
  sinUnidad: 'Ninguna',
  digitos: 'Dígitos',
  ayudaDigitosComprobante: 'Los comprobantes electrónicos usan 8 dígitos.',
  ayudaDigitosOtros: 'De 1 a 10.',
  reinicio: 'Reinicio',
  ultimoNumero: 'Último número',
  ayudaUltimoNumero: '0 en una serie nueva; el último ya emitido si migras una serie.',
  siguienteNumero: 'Siguiente número',
  crearNotas: 'Crear también las series de nota de crédito y nota de débito con el mismo código',
  ayudaNotas: 'Empiezan en 0, en la misma sucursal. Si alguna ya existe, se avisa y se crean las demás.',
  crearUna: 'Crear serie',
  crearConNotas: 'Crear 3 series',
  creada: (codigo: string) => `Serie ${codigo} creada`,
  conAvisos: (codigo: string) => `Serie ${codigo} creada, con avisos en las notas`,
  duplicada: (codigo: string, tipo: string) => `Ya existe la serie ${codigo} de ${tipo} en la empresa`,
  notaCreada: 'creada',
  notaYaExistia: 'ya existía',
  lineaResumen: (tipo: string, codigo: string, resultado: string) => `${tipo} ${codigo}: ${resultado}`,
  separadorResumen: '. ',
} as const;

/** Formato esperado de la serie según el tipo, bajo el campo mientras no hay error. */
export const AYUDAS_SERIE = {
  FACTURA: 'F y 3 letras o dígitos: F001.',
  BOLETA: 'B y 3 letras o dígitos: B001.',
  notas: 'F o B y 3 letras o dígitos, según el comprobante que corrigen.',
  otros: 'De 1 a 10 letras mayúsculas o dígitos.',
} as const;

export const FILTROS_SERIES = {
  empresa: 'Empresa',
  sucursal: 'Sucursal',
  grupo: 'Grupo',
  tipo: 'Tipo',
  estado: 'Estado',
  buscar: 'Buscar serie',
  todas: 'Todas',
  todos: 'Todos',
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
  digitosFueraDeRango: 'Los dígitos deben estar entre 1 y 10',
  digitosComprobante: 'Los comprobantes electrónicos usan 8 dígitos',
  ultimoNumeroNoCabe: (digitos: number) => `El último número no cabe en ${digitos} dígitos`,
} as const;
