import { diaHabilDeAlerta, type PlazoArco } from '../../domain/arco/plazo-arco.js';
import type { CalendarioArco } from '../ports/dependencias-externas-arco.port.js';

/** Vencimiento y fechas de alerta a `diasHabiles` días hábiles de `desde`, sin contarlo. */
export async function plazoEnDiasHabiles(calendario: CalendarioArco, desde: string, diasHabiles: number): Promise<PlazoArco> {
  const fechaTrasDiasHabiles = (dias: number) => calendario.sumarDiasHabiles(desde, dias);
  return {
    diasHabiles,
    venceEn: await fechaTrasDiasHabiles(diasHabiles),
    alerta50En: await fechaTrasDiasHabiles(diaHabilDeAlerta(diasHabiles, 50)),
    alerta80En: await fechaTrasDiasHabiles(diaHabilDeAlerta(diasHabiles, 80)),
  };
}
