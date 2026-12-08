import { CODIGOS_ERROR_REGISTRO_VENTAS, FORMATOS_REGISTRO_VENTAS, type FormatoRegistroVentas } from './registro-ventas';

/** Como se escriben en Perú: «Setiembre». */
export const NOMBRES_MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'] as const;

/** Código de `GET /v1/fe/registro-ventas` → texto del panel. Pisa el del monitor, que habla de filtros y rangos. */
export const MENSAJES_ERROR_REGISTRO_VENTAS: Readonly<Record<string, string>> = {
  [CODIGOS_ERROR_REGISTRO_VENTAS.exportacionDemasiadoGrande]:
    'El periodo tiene más de 10 000 comprobantes y no se puede descargar desde aquí. Pida el registro por otra vía mientras llega la exportación en segundo plano.',
  [CODIGOS_ERROR_REGISTRO_VENTAS.auditoriaNoDisponible]: 'No se pudo registrar la descarga en la auditoría. Intente en unos minutos.',
  [CODIGOS_ERROR_REGISTRO_VENTAS.periodoInvalido]: 'El periodo no es válido. Elija un mes y un año.',
  [CODIGOS_ERROR_REGISTRO_VENTAS.empresaNoEncontrada]: 'La empresa no existe o está inactiva.',
  [CODIGOS_ERROR_REGISTRO_VENTAS.emisorNoEncontrado]: 'La empresa no tiene emisor electrónico configurado.',
};

interface TextosFormato {
  nombre: string;
  corto: string;
  detalle: string;
  icono: string;
}

/** Tarjetas del formato (artboard FE-RegistroVentas). */
export const TEXTOS_FORMATO: Readonly<Record<FormatoRegistroVentas, TextosFormato>> = {
  [FORMATOS_REGISTRO_VENTAS.xlsx]: {
    nombre: 'Excel (detalle y totales)',
    corto: 'Excel',
    detalle: 'Una fila por comprobante y una hoja de resumen por tipo. Para revisar o enviar al contador.',
    icono: 'table_view',
  },
  [FORMATOS_REGISTRO_VENTAS.sireTxt]: {
    nombre: 'TXT para SIRE',
    corto: 'TXT',
    detalle: 'Archivo de reemplazo de la propuesta del Registro de Ventas (RVIE), listo para subir en SUNAT.',
    icono: 'description',
  },
};

/** Textos del panel (artboard FE-RegistroVentas). */
export const MENSAJES_REGISTRO_VENTAS = {
  accion: 'Registro de ventas',
  titulo: 'Registro de ventas',
  subtitulo: 'Comprobantes de un mes para SIRE o para revisar en Excel',
  empresa: 'Empresa',
  opcionEmpresa: (razonSocial: string, ruc: string) => `${razonSocial} · RUC ${ruc}`,
  ayudaEmpresas: 'Solo empresas con emisor electrónico configurado.',
  ayudaEmpresaUnica: 'Es la única empresa con emisor electrónico.',
  sinEmpresas: 'No hay empresas con emisor configurado',
  sinEmpresasDetalle: 'Configure el emisor electrónico de una empresa para poder sacar su registro de ventas.',
  irAEmisores: 'Ir a Emisor electrónico',
  mes: 'Mes',
  anio: 'Año',
  ayudaPeriodo: (ultimoDia: number, textoPeriodo: string) => `Del 1 al ${ultimoDia} de ${textoPeriodo}, por fecha de emisión.`,
  formato: 'Formato',
  nota: 'Los comprobantes pendientes de respuesta de SUNAT no se incluyen. El Excel indica cuántos quedaron fuera.',
  resumen: (razonSocial: string, mes: string, anio: number, formatoCorto: string) => `${razonSocial} · ${mes} ${anio} · ${formatoCorto}`,
  cerrar: 'Cerrar',
  descargar: 'Descargar',
  descargando: 'Descargando…',
  descargado: (textoPeriodo: string, formatoCorto: string) => `Registro descargado · ${textoPeriodo} · ${formatoCorto}`,
  errorEmpresas: 'No se pudo leer la lista de empresas.',
} as const;
