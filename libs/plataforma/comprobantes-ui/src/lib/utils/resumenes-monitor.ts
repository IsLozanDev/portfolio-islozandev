import type { DetalleMonitor } from '../models/comprobante-monitor';
import { ETIQUETAS_TIPO_COMPROBANTE, type EstadoComprobante } from '../models/estado-comprobante';
import { MENSAJES_DETALLE_MONITOR } from '../models/mensajes-monitor';
import { formatoHora } from './fechas';
import { formatoMonto } from './monto';

export type SeccionDetalle = 'comprobante' | 'respuesta' | 'envios' | 'archivos';

const SEPARADOR = ' · ';
const SECCION_POR_ESTADO: Partial<Record<EstadoComprobante, SeccionDetalle>> = {
  RECHAZADO: 'respuesta',
  ACEPTADO_CON_OBSERVACIONES: 'respuesta',
  PENDIENTE_ENVIO: 'envios',
};
const SECCION_POR_DEFECTO: SeccionDetalle = 'comprobante';

/** La sección que el usuario necesita primero según el estado; si ninguna, «Comprobante». */
export function seccionExpandida(estado: EstadoComprobante): SeccionDetalle {
  return SECCION_POR_ESTADO[estado] ?? SECCION_POR_DEFECTO;
}

/** «Factura · S/ 236,00 · Cliente SAC». */
export function resumenComprobante(detalle: Pick<DetalleMonitor, 'tipo' | 'total' | 'moneda' | 'adquirente'>): string {
  return [ETIQUETAS_TIPO_COMPROBANTE[detalle.tipo], formatoMonto(detalle.total, detalle.moneda), detalle.adquirente.nombre].join(SEPARADOR);
}

/** «2033 · El dato ingresado…» o «Sin respuesta». */
export function resumenRespuesta(detalle: Pick<DetalleMonitor, 'codigoRespuesta' | 'descripcionRespuesta'>): string {
  if (detalle.codigoRespuesta === null) return MENSAJES_DETALLE_MONITOR.sinRespuesta;
  return [detalle.codigoRespuesta, detalle.descripcionRespuesta].filter(Boolean).join(SEPARADOR);
}

/** «3 intentos · próximo 10:45» o «1 intento». */
export function resumenEnvios(detalle: Pick<DetalleMonitor, 'intentosEnvio' | 'proximoIntentoEn'>): string {
  const cantidad = detalle.intentosEnvio.length;
  const intentos = cantidad === 1 ? '1 intento' : `${cantidad} intentos`;
  return detalle.proximoIntentoEn ? `${intentos}${SEPARADOR}próximo ${formatoHora(detalle.proximoIntentoEn)}` : intentos;
}

/** «XML · CDR · PDF»; lo que aún no está, «pendiente». */
export function resumenArchivos(detalle: Pick<DetalleMonitor, 'tieneXml' | 'tieneCdr'>, conPdf: boolean): string {
  const partes = [detalle.tieneXml ? 'XML' : 'XML pendiente', detalle.tieneCdr ? 'CDR' : 'CDR pendiente'];
  return (conPdf ? [...partes, 'PDF'] : partes).join(SEPARADOR);
}
