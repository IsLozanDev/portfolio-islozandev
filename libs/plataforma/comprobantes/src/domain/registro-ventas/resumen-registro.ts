import { ESCALA_MONTO } from '../comprobante/dinero.js';
import { CODIGO_SUNAT_POR_TIPO, type CodigoTipoComprobante } from '../comprobante/tipo-comprobante.js';
import { faltaTipoCambio, montosEnCero, type FilaRegistroVentas, type MontosRegistro } from './fila-registro-ventas.js';

/** Cantidad y totales en PEN de un tipo de comprobante; las notas de crédito restan. */
export interface TotalesPorTipo {
  tipo: CodigoTipoComprobante;
  cantidad: number;
  montos: MontosRegistro;
}

/** La hoja «Resumen» del XLSX (spec 119). */
export interface ResumenRegistro {
  /** Solo los tipos con comprobantes, en el orden 01, 03, 07, 08. */
  porTipo: TotalesPorTipo[];
  cantidad: number;
  /** En moneda extranjera sin tipo de cambio: cuentan, pero sus montos no suman en PEN. */
  sinTipoCambio: number;
  /** PENDIENTE_ENVIO y ENVIADO del periodo, que no van al registro. */
  pendientesExcluidos: number;
}

const ORDEN_DE_TIPOS = Object.values(CODIGO_SUNAT_POR_TIPO);
const CLAVES_MONTO = ['gravado', 'exonerado', 'inafecto', 'igv', 'total'] as const satisfies readonly (keyof MontosRegistro)[];

/** En PEN tal cual; en moneda extranjera, por su tipo de cambio y a dos decimales. */
function enSoles(fila: FilaRegistroVentas): MontosRegistro {
  const { tipoCambio, montos } = fila;
  if (tipoCambio === null) return montos;
  const convertidos = montosEnCero();
  for (const clave of CLAVES_MONTO) convertidos[clave] = montos[clave].multiplicar(tipoCambio, ESCALA_MONTO);
  return convertidos;
}

function sumar(acumulados: MontosRegistro, montos: MontosRegistro): MontosRegistro {
  const suma = montosEnCero();
  for (const clave of CLAVES_MONTO) suma[clave] = acumulados[clave].sumar(montos[clave]);
  return suma;
}

/** Acumula las filas a medida que se escriben: la exportación no las guarda en memoria. */
export class AcumuladorResumen {
  private readonly porTipo = new Map<CodigoTipoComprobante, TotalesPorTipo>();
  private sinTipoCambio = 0;

  agregar(filas: readonly FilaRegistroVentas[]): void {
    for (const fila of filas) this.agregarFila(fila);
  }

  resumen(pendientesExcluidos: number): ResumenRegistro {
    const porTipo = ORDEN_DE_TIPOS.flatMap((tipo) => this.porTipo.get(tipo) ?? []);
    const cantidad = porTipo.reduce((suma, totales) => suma + totales.cantidad, 0);
    return { porTipo, cantidad, sinTipoCambio: this.sinTipoCambio, pendientesExcluidos };
  }

  private agregarFila(fila: FilaRegistroVentas): void {
    const actuales = this.porTipo.get(fila.tipo) ?? { tipo: fila.tipo, cantidad: 0, montos: montosEnCero() };
    const sinConvertir = faltaTipoCambio(fila);
    if (sinConvertir) this.sinTipoCambio += 1;
    const montos = sinConvertir ? actuales.montos : sumar(actuales.montos, enSoles(fila));
    this.porTipo.set(fila.tipo, { tipo: fila.tipo, cantidad: actuales.cantidad + 1, montos });
  }
}
