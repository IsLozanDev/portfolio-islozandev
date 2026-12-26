import type { TonoEstado } from '@vitrina/shared/ui';
import { ESTADOS_ABIERTOS } from '../models/estados-arco';
import { PORCENTAJE_ADVERTENCIA_PLAZO, PORCENTAJE_ERROR_PLAZO, PORCENTAJE_TOTAL } from '../models/limites-arco';
import { MENSAJES_PLAZO_ARCO, textoQuedanDiasHabiles } from '../models/mensajes-arco';
import type { SolicitudArcoListada } from '../models/solicitud-arco';

/** Lo que pinta el chip de plazo; `prorrogada` suma la marca «Prorrogada». */
export interface PlazoArcoVista {
  texto: string;
  tono: TonoEstado;
  prorrogada: boolean;
}

export type DatosPlazoArco = Pick<
  SolicitudArcoListada,
  'estado' | 'plazoDiasHabiles' | 'diasHabilesRestantes' | 'vencida' | 'venceEn' | 'respondidaEn' | 'prorrogada'
>;

/** Cuánto del plazo ya pasó, de 0 a 100. Los días hábiles los calcula la API: dependen de feriados y del sábado del tenant. */
export function porcentajeConsumido(plazoDiasHabiles: number, diasHabilesRestantes: number): number {
  return ((plazoDiasHabiles - diasHabilesRestantes) / plazoDiasHabiles) * PORCENTAJE_TOTAL;
}

/** `info` al empezar, `advertencia` desde el 50 % consumido y `error` desde el 80 % (TR-CA-220). */
export function tonoPorConsumo(porcentaje: number): TonoEstado {
  if (porcentaje >= PORCENTAJE_ERROR_PLAZO) return 'error';
  if (porcentaje >= PORCENTAJE_ADVERTENCIA_PLAZO) return 'advertencia';
  return 'info';
}

function plazoAbierto({ plazoDiasHabiles, diasHabilesRestantes, vencida }: DatosPlazoArco): Omit<PlazoArcoVista, 'prorrogada'> {
  if (vencida) return { texto: MENSAJES_PLAZO_ARCO.vencida, tono: 'error' };
  const restantes = diasHabilesRestantes ?? 0;
  const texto = restantes === 0 ? MENSAJES_PLAZO_ARCO.venceHoy : textoQuedanDiasHabiles(restantes);
  return { texto, tono: tonoPorConsumo(porcentajeConsumido(plazoDiasHabiles, restantes)) };
}

/** El chip según el estado: las abiertas, por plazo consumido; las respondidas, en plazo o no; las demás, sin chip. */
export function plazoDeSolicitud(datos: DatosPlazoArco): PlazoArcoVista | null {
  if (ESTADOS_ABIERTOS.includes(datos.estado)) return { ...plazoAbierto(datos), prorrogada: datos.prorrogada };
  if (!datos.respondidaEn) return null;
  const enPlazo = datos.respondidaEn <= datos.venceEn;
  return enPlazo
    ? { texto: MENSAJES_PLAZO_ARCO.enPlazo, tono: 'exito', prorrogada: datos.prorrogada }
    : { texto: MENSAJES_PLAZO_ARCO.fueraDePlazo, tono: 'error', prorrogada: datos.prorrogada };
}
