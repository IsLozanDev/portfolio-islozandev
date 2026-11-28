import { MontoSuperaSaldoError } from '../errores.js';
import { Decimal, ESCALA_MONTO, redondear2 } from '../comprobante/dinero.js';
import type { EstadoComprobante, Moneda, TipoNotaComprobante } from '../comprobante/tipo-comprobante.js';

/** Lo que el saldo necesita de cada nota ya emitida sobre el origen. */
export interface NotaDelOrigen {
  tipo: TipoNotaComprobante;
  total: Decimal;
  estado: EstadoComprobante;
}

const ESTADO_SIN_EFECTO: EstadoComprobante = 'RECHAZADO';
const SIMBOLO_MONEDA: Readonly<Record<Moneda, string>> = { PEN: 'S/', USD: 'US$' };

/** Una nota rechazada no existe para SUNAT; una pendiente ya reservó su número y su monto. */
function cuentaParaElSaldo(nota: NotaDelOrigen): boolean {
  return nota.estado !== ESTADO_SIN_EFECTO;
}

/** total del origen − Σ notas de crédito + Σ notas de débito, sin las rechazadas. */
export function calcularSaldo(totalOrigen: Decimal, notas: readonly NotaDelOrigen[]): Decimal {
  return notas
    .filter(cuentaParaElSaldo)
    .reduce((saldo, nota) => (nota.tipo === 'NOTA_CREDITO' ? saldo.restar(nota.total) : saldo.sumar(nota.total)), totalOrigen.aEscala(ESCALA_MONTO));
}

export function tieneNotasDeCreditoVivas(notas: readonly NotaDelOrigen[]): boolean {
  return notas.some((nota) => nota.tipo === 'NOTA_CREDITO' && cuentaParaElSaldo(nota));
}

/** «S/ 18,00»: el formato del mensaje al usuario. */
export function formatearMonto(valor: Decimal, moneda: Moneda): string {
  return `${SIMBOLO_MONEDA[moneda]} ${redondear2(valor).aTexto().replace('.', ',')}`;
}

/** TR-CA-143: MontoSuperaSaldoError con el saldo formateado. */
export function exigirDentroDelSaldo(monto: Decimal, saldo: Decimal, moneda: Moneda): void {
  if (monto.esMayorQue(saldo)) throw new MontoSuperaSaldoError(formatearMonto(saldo, moneda));
}
