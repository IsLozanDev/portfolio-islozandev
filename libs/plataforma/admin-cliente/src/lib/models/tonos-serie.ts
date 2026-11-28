import type { TonoEstado } from '@vitrina/shared/ui';

const TONO_SERIE_ACTIVA: TonoEstado = 'exito';
const TONO_SERIE_INACTIVA: TonoEstado = 'neutro';

export function tonoDeSerie(activa: boolean): TonoEstado {
  return activa ? TONO_SERIE_ACTIVA : TONO_SERIE_INACTIVA;
}
