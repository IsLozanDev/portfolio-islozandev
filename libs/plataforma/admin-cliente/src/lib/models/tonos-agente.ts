import type { TonoEstado } from '@vitrina/shared/ui';
import type { EstadoAgente } from './agente';

export const TONOS_AGENTE: Readonly<Record<EstadoAgente, TonoEstado>> = {
  EN_LINEA: 'exito',
  FUERA_DE_LINEA: 'advertencia',
  REVOCADO: 'neutro',
  SIN_DATOS: 'neutro',
};
