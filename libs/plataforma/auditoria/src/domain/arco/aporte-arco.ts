import type { DecisionArco } from './decision-arco.js';
import { AportesConErrorError, AportesPendientesError } from './errores-arco.js';

export const ESTADOS_APORTE = ['PENDIENTE', 'APORTADO', 'SIN_DATOS', 'ERROR'] as const;
export type EstadoAporte = (typeof ESTADOS_APORTE)[number];

/** Los que una nueva recolección vuelve a pedir. */
const ESTADOS_APORTE_REINTENTABLES: readonly EstadoAporte[] = ['PENDIENTE', 'ERROR'];

export type DatosAporte = Record<string, unknown>;

/** Lo que un aportante responde sobre el titular. El fallo no es una respuesta: lo registra la recolección. */
export type ResultadoAporte = { estado: 'APORTADO'; datos: DatosAporte } | { estado: 'SIN_DATOS' };

export const APORTE_SIN_DATOS: ResultadoAporte = { estado: 'SIN_DATOS' };
export const APORTE_CON_ERROR = { estado: 'ERROR' } as const;
export type ResultadoIntentoAporte = ResultadoAporte | typeof APORTE_CON_ERROR;

/** Los datos del titular que entrega un componente o producto para una solicitud (aud.aporte_arco). */
export interface AporteArco {
  solicitudId: string;
  /** Código en mayúsculas del componente o producto: `PER`, `AUD`. */
  aportante: string;
  estado: EstadoAporte;
  /** Solo en APORTADO. */
  datos: DatosAporte | null;
  aportadoEn: Date | null;
  intentos: number;
}

export function esReintentable(aporte: AporteArco): boolean {
  return ESTADOS_APORTE_REINTENTABLES.includes(aporte.estado);
}

/** El intento siguiente de un aportante: conserva la cuenta de intentos del anterior. */
export function aporteIntentado(
  identidad: Pick<AporteArco, 'solicitudId' | 'aportante'>,
  previo: AporteArco | undefined,
  resultado: ResultadoIntentoAporte,
  ahora: Date,
): AporteArco {
  return {
    solicitudId: identidad.solicitudId,
    aportante: identidad.aportante,
    estado: resultado.estado,
    datos: resultado.estado === 'APORTADO' ? resultado.datos : null,
    aportadoEn: resultado.estado === 'ERROR' ? null : ahora,
    intentos: (previo?.intentos ?? 0) + 1,
  };
}

/**
 * Regla de respuesta de un ACCESO: el compilado no sale con aportes sin contestar, y con alguno fallido solo si la
 * decisión reconoce que la entrega es parcial.
 */
export function exigirAportesRespondibles(aportes: readonly AporteArco[], decision: DecisionArco): void {
  if (aportes.some((aporte) => aporte.estado === 'PENDIENTE')) throw new AportesPendientesError();
  if (decision !== 'PROCEDE_PARCIAL' && aportes.some((aporte) => aporte.estado === 'ERROR')) throw new AportesConErrorError();
}
