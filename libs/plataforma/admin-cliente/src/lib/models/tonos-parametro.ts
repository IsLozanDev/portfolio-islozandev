import type { TonoEstado } from '@vitrina/shared/ui';
import type { OrigenValor } from './parametro';

/** Cuanto más específico el origen, más se destaca: el defecto es neutro y la sucursal, verde. */
export const TONOS_ORIGEN_PARAMETRO: Readonly<Record<OrigenValor, TonoEstado>> = {
  DEFECTO: 'neutro',
  TENANT: 'info',
  EMPRESA: 'info',
  SUCURSAL: 'exito',
};

export const TONO_SIN_EFECTO: TonoEstado = 'advertencia';
export const TONO_SOLO_LECTURA: TonoEstado = 'neutro';
export const TONO_RETIRADO: TonoEstado = 'advertencia';
