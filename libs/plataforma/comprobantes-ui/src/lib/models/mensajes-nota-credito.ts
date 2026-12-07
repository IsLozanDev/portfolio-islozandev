/** Códigos de la emisión que el panel trata aparte del mensaje en la franja. */
export const CODIGOS_ERROR_NOTA_CREDITO = {
  serieAmbigua: 'SERIE_AMBIGUA',
} as const;

/** Código de `POST …/notas-credito` (spec 54) → texto en español. COMPROBANTE_NO_ENCONTRADO ya está en el monitor. */
export const MENSAJES_ERROR_NOTA_CREDITO: Readonly<Record<string, string>> = {
  SOLICITUD_INVALIDA: 'Revise los datos de la nota: hay un campo con un formato no válido.',
  DATOS_COMPROBANTE_INVALIDOS: 'Las líneas de la nota no son válidas. Revise cantidades y montos.',
  EMISOR_NO_ENCONTRADO: 'La empresa no tiene emisor electrónico configurado.',
  ORIGEN_NO_ACEPTADO: 'Solo se emiten notas sobre comprobantes aceptados por SUNAT.',
  EMISOR_NO_HABILITADO: 'El emisor electrónico no está habilitado para emitir.',
  IDEMPOTENCIA_CONFLICTO: 'Ya se envió otra nota con esta solicitud. Cierre el panel y vuelva a abrirlo.',
  TIPO_NOTA_NO_SOPORTADO: 'Ese tipo de nota de crédito no está disponible.',
  NOTA_SOBRE_NOTA: 'No se emite una nota de crédito sobre otra nota.',
  MONTO_SUPERA_SALDO: 'El monto supera el saldo disponible del comprobante. Pulse Actualizar para ver el saldo vigente.',
  NOTA_TOTAL_CON_NOTAS_PREVIAS: 'El comprobante ya tiene notas de crédito: elija una devolución, un descuento o una disminución.',
  SERIE_NOTA_NO_CONFIGURADA: 'La sucursal no tiene una serie de notas de crédito activa.',
  SERIE_NO_CORRESPONDE: 'La serie no corresponde: debe empezar con la letra del comprobante (F o B) y tener 4 caracteres.',
  [CODIGOS_ERROR_NOTA_CREDITO.serieAmbigua]: 'La sucursal tiene varias series de notas de crédito. Escriba la serie.',
  CODIGO_SUNAT_INVALIDO: 'Un código de la nota no está en el catálogo de SUNAT.',
};

/** Textos del panel (artboard FE-NotaCredito). */
export const MENSAJES_NOTA_CREDITO = {
  accion: 'Nota de crédito',
  titulo: 'Nota de crédito',
  modifica: (tipoOrigen: string, numero: string, adquirente: string) => `Modifica la ${tipoOrigen} ${numero} · ${adquirente}`,
  totalOrigen: 'Total del comprobante',
  saldoDisponible: 'Saldo disponible',
  tipo: 'Tipo de nota de crédito',
  opcionTipo: (codigo: string, nombre: string) => `${codigo} · ${nombre}`,
  ayudaTipo: 'Las anulaciones (01, 02) y la devolución total (06) copian todas las líneas.',
  ayudaTipoBloqueado: 'Las anulaciones y la devolución total no están disponibles: el comprobante ya tiene notas de crédito.',
  motivo: 'Motivo',
  ayudaMotivo: 'Entre 5 y 250 caracteres. Se imprime en la nota.',
  contadorMotivo: (largo: number, maximo: number) => `${largo}/${maximo}`,
  lineas: 'Líneas',
  copiadasDelOrigen: 'copiadas del origen',
  repiteLineas: (cantidad: number, tipoOrigen: string) => `La nota repite las ${cantidad} líneas de la ${tipoOrigen} y la anula por completo.`,
  lineasDelOrigen: 'Líneas del origen',
  marcadas: (cantidad: number) => (cantidad === 1 ? '1 marcada' : `${cantidad} marcadas`),
  grupoLineas: 'Líneas que entran en la nota',
  detalleLinea: (cantidad: string, unidad: string, valorUnitario: string) => `${cantidad} ${unidad} × ${valorUnitario} sin IGV`,
  cantidadADevolver: 'Cantidad a devolver',
  unaMenos: 'Una menos',
  unaMas: 'Una más',
  deCantidad: (cantidad: number) => `de ${cantidad}`,
  descuento: 'Descuento sin IGV (S/)',
  descripcionCorrecta: 'Descripción correcta',
  ayudaCorreccion: 'La corrección va con monto 0: solo cambia la descripción.',
  descripcion: 'Descripción',
  montoSinIgv: 'Monto sin IGV (S/)',
  afectacion: 'Afectación del IGV',
  ayudaAfectacionUnica: (afectacion: string) => `Afectación: ${afectacion}, la única del origen.`,
  valorVenta: 'Valor de venta',
  igv: (porcentaje: string) => `IGV ${porcentaje} %`,
  totalNota: 'Total de la nota',
  superaSaldo: (saldo: string) => `El monto supera el saldo disponible del comprobante (${saldo}).`,
  serie: 'Serie de la nota',
  ayudaSerie: (letra: string) => `Empieza con ${letra}, como el comprobante. Ejemplo: ${letra}C01.`,
  pie: 'Se envía a SUNAT al emitir.',
  emitir: 'Emitir nota',
  emitida: (numero: string) => `Nota de crédito ${numero} emitida`,
  /** Botón del aviso de plazo de baja vencido (spec 58). */
  emitirAnulacion: 'Emitir NC 01',
} as const;

/** Cat. 07, como lo nombra la ayuda de la línea libre. */
export const NOMBRES_AFECTACION: Readonly<Record<string, string>> = {
  '10': 'gravado (10)',
  '20': 'exonerado (20)',
  '30': 'inafecto (30)',
};

/** Como nombra el encabezado al comprobante origen. */
export const NOMBRE_TIPO_ORIGEN: Readonly<Record<string, string>> = {
  '01': 'factura',
  '03': 'boleta',
};
