import { TIPO_NOTA_POR_DEFECTO, TIPOS_NOTA_CREDITO, type CodigoTipoNotaCredito, type TipoNotaCredito } from '../models/nota-credito';
import { aUnidades, ESCALA_MONTO } from './monto';

export type TipoNotaDisponible = TipoNotaCredito & { bloqueado: boolean };

/** Saldo menor que el total: ya hay notas de crédito vivas sobre el comprobante. */
export function tieneNotasPrevias(total: string, saldo: string): boolean {
  const totalEnUnidades = aUnidades(total, ESCALA_MONTO) ?? 0n;
  const saldoEnUnidades = aUnidades(saldo, ESCALA_MONTO) ?? 0n;
  return saldoEnUnidades < totalEnUnidades;
}

/** Con notas previas, las anulaciones y la devolución total quedan bloqueadas (el back respondería NOTA_TOTAL_CON_NOTAS_PREVIAS). */
export function tiposNotaDisponibles(total: string, saldo: string): TipoNotaDisponible[] {
  const conNotasPrevias = tieneNotasPrevias(total, saldo);
  return TIPOS_NOTA_CREDITO.map((tipo) => ({ ...tipo, bloqueado: conNotasPrevias && tipo.forma === 'TOTAL' }));
}

/** El pedido en `?tipo=` si existe y no está bloqueado; si no, la NC 07. */
export function tipoInicial(pedido: string | null, disponibles: readonly TipoNotaDisponible[]): CodigoTipoNotaCredito {
  const elegido = disponibles.find((tipo) => tipo.codigo === pedido && !tipo.bloqueado);
  return elegido?.codigo ?? TIPO_NOTA_POR_DEFECTO;
}
