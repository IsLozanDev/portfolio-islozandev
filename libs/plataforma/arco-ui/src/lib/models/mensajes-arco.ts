export const MENSAJE_ERROR_DESCONOCIDO = 'No se pudo completar la acción. Inténtelo de nuevo.';
export const MENSAJE_SOLICITUD_CAMBIADA = 'La solicitud cambió. Se cargó la versión actual.';

/** Textos del chip de plazo (spec 67). */
export const MENSAJES_PLAZO_ARCO = {
  vencida: 'Vencida',
  venceHoy: 'Vence hoy',
  enPlazo: 'En plazo',
  fueraDePlazo: 'Fuera de plazo',
  prorrogada: 'Prorrogada',
} as const;

export const textoQuedanDiasHabiles = (dias: number): string => (dias === 1 ? 'Queda 1 día hábil' : `Quedan ${dias} días hábiles`);

export const TITULOS_ARCO = {
  bandeja: 'Solicitudes ARCO',
  registro: 'Registrar solicitud ARCO',
  detalle: 'Solicitud ARCO',
  cumplimiento: 'Cumplimiento de solicitudes ARCO',
} as const;

export const SIN_DATO = '—';

/** Textos de la bandeja (spec 67). */
export const MENSAJES_BANDEJA_ARCO = {
  registrar: 'Registrar solicitud',
  cumplimiento: 'Cumplimiento',
  verDetalle: 'Ver solicitud',
  sinSolicitudes: 'No hay solicitudes con este filtro',
  filtroEstado: 'Estado',
  filtroDerecho: 'Derecho',
  vistaAbiertas: 'Abiertas',
  vistaTodas: 'Todas',
  todos: 'Todos',
  soloVencidas: 'Solo vencidas',
} as const;

export const COLUMNAS_BANDEJA_ARCO = {
  numero: 'Número',
  derecho: 'Derecho',
  titular: 'Titular',
  canal: 'Canal',
  estado: 'Estado',
  recibidaEn: 'Recibida',
  plazo: 'Plazo',
  venceEn: 'Vence',
} as const;

export const textoTitular = (nombre: string, tipoDocumento: string, numeroDocumento: string): string => `${nombre} · ${tipoDocumento} ${numeroDocumento}`;

/** Textos del registro de una solicitud (spec 67). */
export const MENSAJES_REGISTRO_ARCO = {
  seccionSolicitud: 'Solicitud',
  seccionTitular: 'Titular',
  seccionDocumento: 'Documento de identidad',
  derecho: 'Derecho',
  canal: 'Canal',
  recibidaEn: 'Fecha de recepción',
  ayudaRecibidaEn: 'Hora de Perú; no puede ser futura. Desde aquí corre el plazo.',
  descripcion: 'Descripción del pedido',
  tipoDocumento: 'Tipo de documento',
  numeroDocumento: 'Número de documento',
  nombre: 'Nombre del titular',
  correo: 'Correo del titular',
  ayudaCorreoObligatorio: 'Obligatorio en canal correo: por ahí se responde.',
  ayudaCorreoOpcional: 'Opcional en canal presencial; sin correo, la respuesta se entrega a mano.',
  zonaDocumento: 'Suba una copia del documento de identidad (PDF, JPG o PNG)',
  ayudaDocumento: '«Registrar» se habilita cuando el archivo pasa el análisis.',
  registrar: 'Registrar',
  registrando: 'Registrando…',
} as const;

/** Errores locales del registro, antes de ir a la API. */
export const MENSAJES_VALIDACION_ARCO = {
  fechaFutura: 'La fecha de recepción no puede ser futura.',
  correoRequerido: 'En canal correo, el correo del titular es obligatorio.',
} as const;

export const textoSolicitudRegistrada = (numero: string): string => `Solicitud ${numero} registrada`;
export const textoVenceEl = (fecha: string): string => `Vence el ${fecha}.`;

/** Textos de la vista genérica de los datos de un aporte (spec 67). */
export const MENSAJES_DATOS_APORTE = {
  sinRegistros: 'Sin registros',
  sinDatos: 'Este sistema no entregó datos.',
  si: 'Sí',
  no: 'No',
  truncado: 'Se muestran los últimos 5 000 accesos',
} as const;

export const textoRegistrosAnidados = (cantidad: number): string => (cantidad === 1 ? '1 registro' : `${cantidad} registros`);

/** Textos del detalle de una solicitud (spec 67). */
export const MENSAJES_DETALLE_ARCO = {
  volver: 'Volver a solicitudes',
  noExiste: 'La solicitud no existe o no es de este tenant',
  seccionSolicitud: 'Solicitud',
  seccionTitular: 'Titular',
  seccionAportes: 'Aportes',
  seccionDecision: 'Decisión y respuesta',
  canal: 'Canal',
  recibidaEn: 'Recibida',
  descripcion: 'Descripción',
  plazo: 'Plazo',
  venceEn: 'Vence',
  venceOriginalEn: 'Vencimiento original',
  alertas: 'Alertas emitidas',
  sinAlertas: 'Ninguna todavía',
  nombre: 'Nombre',
  documento: 'Documento',
  correo: 'Correo',
  sinCorreo: 'Sin correo: la respuesta se entrega a mano',
  verFicha: 'Ver ficha de la persona',
  descargarDocumento: 'Descargar documento de identidad',
  sinAportes: 'Los aportes se recolectan al iniciar la atención.',
  aportadoEn: 'Aportado',
  decision: 'Decisión',
  sinDecision: 'Sin decisión',
  decididaEn: 'Decidida',
  fundamento: 'Fundamento',
  prorroga: 'Prórroga',
  sinProrroga: 'Sin prórroga',
  ejecutadaEn: 'Ejecutada',
  respondidaEn: 'Respondida',
  pendiente: 'Pendiente',
  descargarCompilado: 'Descargar compilado',
} as const;

export const textoPlazoDiasHabiles = (dias: number): string => `${dias} días hábiles`;
export const textoAlerta = (umbral: number, fecha: string): string => `${umbral} % · ${fecha}`;
export const textoIntentos = (intentos: number): string => (intentos === 1 ? '1 intento' : `${intentos} intentos`);
export const textoProrrogaEl = (fecha: string, justificacion: string): string => `${fecha} · ${justificacion}`;
export const textoCantidadAportes = (cantidad: number): string => (cantidad === 1 ? '1 aporte' : `${cantidad} aportes`);
export const textoConError = (cantidad: number): string => (cantidad === 1 ? '1 con error' : `${cantidad} con error`);
export const textoAportesPendientes = (cantidad: number): string => (cantidad === 1 ? '1 pendiente' : `${cantidad} pendientes`);
export const textoRecibidaVence = (canal: string, recibida: string, vence: string): string => `${canal} · recibida ${recibida} · vence ${vence}`;

/** Botones, confirmaciones y avisos de los pasos de la atención (spec 67). */
export const MENSAJES_ACCIONES_ARCO = {
  iniciarAtencion: 'Iniciar atención',
  reintentarAportes: 'Reintentar aportes',
  decidir: 'Decidir',
  prorrogar: 'Prorrogar',
  marcarEjecutada: 'Marcar ejecutada',
  responder: 'Responder',
  textoIniciarAtencion: 'Se piden los aportes a cada sistema que guarda datos del titular.',
  confirmarReintento: '¿Reintentar los aportes con error?',
  textoReintento: 'Se vuelven a pedir solo los aportes pendientes o con error.',
  confirmarEjecucion: '¿Marcar la solicitud como ejecutada?',
  textoEjecucion: 'Confirmo que el cambio se hizo en los sistemas.',
  confirmarRespuesta: '¿Responder al titular?',
  sinCorreoRespuesta: 'El titular no tiene correo: la respuesta se entrega a mano.',
  sinCorreoRespuestaConCompilado: 'El titular no tiene correo: la respuesta y el compilado se entregan a mano.',
  atencionIniciada: 'Atención iniciada',
  aportesReintentados: 'Aportes reintentados',
  decisionRegistrada: 'Decisión registrada',
  ejecucionMarcada: 'Ejecución registrada',
  respuestaEnviada: 'Respuesta registrada',
  plazoProrrogado: 'Plazo prorrogado',
} as const;

export const textoConfirmarInicio = (numero: string): string => `¿Iniciar la atención de ${numero}?`;
export const textoRespuestaPorCorreo = (correo: string): string => `Se envía la respuesta a ${correo}.`;

/** Textos del panel «Decidir» (spec 67). */
export const MENSAJES_PANEL_DECIDIR = {
  titulo: 'Decidir la solicitud',
  decision: 'Decisión',
  fundamento: 'Fundamento',
  ayudaFundamento: 'De 20 a 2000 caracteres. El titular lo recibe en la respuesta.',
  conAporteEnError: 'Un aporte terminó con error: solo se puede decidir «Procede en parte» o «Improcedente».',
  avisoImprocedente: 'Improcedente cierra la solicitud y responde al titular con el fundamento en este mismo paso.',
  guardar: 'Registrar decisión',
  guardando: 'Registrando…',
  textoConfirmar: 'La decisión no se puede cambiar después.',
  textoConfirmarImprocedente: 'Se cierra la solicitud y se responde al titular con el fundamento. No se puede deshacer.',
} as const;

export const textoConfirmarDecision = (decision: string): string => `¿Decidir «${decision}»?`;

/** Textos del panel «Prorrogar» (spec 67). */
export const MENSAJES_PANEL_PRORROGAR = {
  titulo: 'Prorrogar el plazo',
  justificacion: 'Justificación',
  ayudaJustificacion: 'De 20 a 2000 caracteres. La prórroga es una sola vez por solicitud.',
  guardar: 'Prorrogar',
  guardando: 'Prorrogando…',
} as const;

export const textoContador = (largo: number, maximo: number): string => `${largo} / ${maximo}`;

/** Textos del cumplimiento mensual (spec 67b). */
export const MENSAJES_CUMPLIMIENTO_ARCO = {
  ayuda: 'Por mes de recepción. Las abiertas con el plazo vencido cuentan como fuera de plazo.',
  anioAnterior: 'Año anterior',
  anioSiguiente: 'Año siguiente',
  totalDelAnio: 'Total del año',
} as const;

export const COLUMNAS_CUMPLIMIENTO_ARCO = {
  mes: 'Mes',
  total: 'Total',
  enPlazo: 'En plazo',
  fueraDePlazo: 'Fuera de plazo',
  enCurso: 'En curso',
  porcentajeEnPlazo: '% en plazo',
} as const;

/** Índice 0 es enero: el mes de la API va de 1 a 12. */
export const NOMBRES_MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const textoSinSolicitudesEnAnio = (anio: number): string => `Sin solicitudes recibidas en ${anio}`;

/** Textos de la cancelación ARCO (spec 68b). */
export const MENSAJES_CANCELACION_ARCO = {
  ejecutar: 'Ejecutar cancelación',
  reintentar: 'Reintentar cancelación',
  ejecutando: 'Ejecutando…',
  textoConfirmar:
    'Personas y notificaciones: se anonimizan los datos del titular. Facturación: los comprobantes se conservan por obligación legal. No se puede deshacer.',
  textoReintento: 'Solo se vuelven a correr los sistemas con error.',
  ejecutada: 'Cancelación ejecutada; ya puedes responder al titular',
  pendiente: 'Pendiente',
  seccion: 'Cancelación',
  sinEjecutar: 'Sin ejecutar',
} as const;

export const COLUMNAS_CANCELACION_ARCO = {
  sistema: 'Sistema',
  resultado: 'Resultado',
  detalle: 'Detalle',
  ejecutadoEn: 'Ejecutado',
  intentos: 'Intentos',
} as const;

export const textoEjecutadaEl = (fecha: string): string => `Ejecutada el ${fecha}`;
export const textoConfirmarCancelacion = (numero: string): string => `Ejecutar la cancelación de ${numero}`;
export const textoConfirmarReintentoCancelacion = (numero: string): string => `Reintentar la cancelación de ${numero}`;
export const textoSistemasConError = (cantidad: number): string =>
  `${cantidad === 1 ? '1 sistema' : `${cantidad} sistemas`} con error. Reintenta la cancelación`;
