import { MENSAJES_DIRECCIONES } from '../models/mensajes-sitio';
import type { DominioSitio } from '../models/sitio';
import { formatoFechaHoraCorta, plazoVerificacionHasta } from './fechas';

export interface DatoDominio {
  etiqueta: string;
  valor: string;
}

function fechaOAunNo(instanteIso: string | null): string {
  return instanteIso ? formatoFechaHoraCorta(instanteIso) : MENSAJES_DIRECCIONES.sinVerificar;
}

/** Fechas del dominio propio: mientras espera DNS o falló, desde cuándo, la última vez y el plazo; luego, la última vez. */
export function datosDominio(dominio: DominioSitio): DatoDominio[] {
  const ultimaVerificacion = { etiqueta: MENSAJES_DIRECCIONES.ultimaVerificacion, valor: fechaOAunNo(dominio.ultimaVerificacionEn) };
  const desde = dominio.verificacionDesde;
  const verificando = dominio.estado === 'PENDIENTE_DNS' || dominio.estado === 'ERROR';
  if (!verificando || !desde) return [ultimaVerificacion];
  const etiquetaPlazo = dominio.estado === 'ERROR' ? MENSAJES_DIRECCIONES.plazoVencido : MENSAJES_DIRECCIONES.plazoHasta;
  return [
    { etiqueta: MENSAJES_DIRECCIONES.verificandoDesde, valor: formatoFechaHoraCorta(desde) },
    ultimaVerificacion,
    { etiqueta: etiquetaPlazo, valor: formatoFechaHoraCorta(plazoVerificacionHasta(desde)) },
  ];
}
