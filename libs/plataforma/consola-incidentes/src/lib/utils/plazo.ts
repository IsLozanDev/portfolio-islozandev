import type { TonoEstado } from '@vitrina/shared/ui';
import type { EstadoIncidente } from '../models/estados-incidente';
import { MENSAJES_PLAZO, textoQuedanHoras, textoVencidoHace } from '../models/mensajes-incidentes';
import { MILISEGUNDOS_POR_HORA, UMBRAL_ADVERTENCIA_HORAS, UMBRAL_ERROR_HORAS } from '../models/plazo-incidente';

/** Lo que pinta el chip de plazo; `ayuda` va como texto emergente. */
export interface PlazoIncidente {
  texto: string;
  tono: TonoEstado;
  ayuda?: string;
}

const MINIMO_HORAS_VENCIDO = 1;

/** Horas hasta `venceEn`, con decimales; negativas si ya venció. */
export function horasRestantes(venceEn: Date, ahora: Date): number {
  return (venceEn.getTime() - ahora.getTime()) / MILISEGUNDOS_POR_HORA;
}

/** «Quedan N h» redondeado hacia arriba (con 7 h 59 min quedan 8 h); vencido, «Vencido hace N h», al menos 1. */
export function textoPlazo(venceEn: Date, ahora: Date): string {
  const horas = horasRestantes(venceEn, ahora);
  if (horas > 0) return textoQuedanHoras(Math.ceil(horas));
  return textoVencidoHace(Math.max(MINIMO_HORAS_VENCIDO, Math.floor(-horas)));
}

/** `info` con más de 24 h, `advertencia` hasta 8 h y `error` con 8 h o menos o vencido. */
export function tonoPlazo(venceEn: Date, ahora: Date): TonoEstado {
  const horas = horasRestantes(venceEn, ahora);
  if (horas <= UMBRAL_ERROR_HORAS) return 'error';
  if (horas <= UMBRAL_ADVERTENCIA_HORAS) return 'advertencia';
  return 'info';
}

/** El chip según el estado; null en `DESCARTADO` y `CERRADO`, que no llevan chip. */
export function plazoDeIncidente(estado: EstadoIncidente, venceEn: Date | null, ahora: Date): PlazoIncidente | null {
  switch (estado) {
    case 'BORRADOR':
      return { texto: MENSAJES_PLAZO.sinPlazo, tono: 'neutro', ayuda: MENSAJES_PLAZO.ayudaSinPlazo };
    case 'ABIERTO':
      return venceEn ? { texto: textoPlazo(venceEn, ahora), tono: tonoPlazo(venceEn, ahora) } : null;
    case 'NOTIFICADO':
      return { texto: MENSAJES_PLAZO.enPlazo, tono: 'exito' };
    case 'NOTIFICADO_FUERA_DE_PLAZO':
      return { texto: MENSAJES_PLAZO.fueraDePlazo, tono: 'advertencia' };
    default:
      return null;
  }
}
