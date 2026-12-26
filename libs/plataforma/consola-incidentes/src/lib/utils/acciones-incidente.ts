import { ESTADOS_NOTIFICADOS, type EstadoIncidente } from '../models/estados-incidente';

export interface AccionesIncidente {
  confirmar: boolean;
  descartar: boolean;
  actualizarMedidas: boolean;
  notificarAnpd: boolean;
  cerrar: boolean;
  descargarInforme: boolean;
}

/** Lo que admite cada estado según el spec 63: un `DESCARTADO` no ofrece nada y un `CERRADO`, solo el informe. */
export function accionesDe(estado: EstadoIncidente): AccionesIncidente {
  const notificado = ESTADOS_NOTIFICADOS.includes(estado);
  return {
    confirmar: estado === 'BORRADOR',
    descartar: estado === 'BORRADOR',
    actualizarMedidas: estado === 'ABIERTO' || notificado,
    notificarAnpd: estado === 'ABIERTO',
    cerrar: notificado,
    descargarInforme: estado !== 'DESCARTADO',
  };
}
