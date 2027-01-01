import { Decimal, ESCALA_MONTO, ESCALA_UNITARIO } from './dinero.js';

/** Grupos del catálogo AFECTACION_IGV (atributo `grupo`) que este spec emite: solo operaciones onerosas. */
export const GRUPOS_AFECTACION = ['GRAVADO', 'EXONERADO', 'INAFECTO'] as const;
export type GrupoAfectacion = (typeof GRUPOS_AFECTACION)[number];

export function esGrupoAfectacion(valor: unknown): valor is GrupoAfectacion {
  return (GRUPOS_AFECTACION as readonly unknown[]).includes(valor);
}

interface DatosLinea {
  codigo: string | null;
  descripcion: string;
  unidad: string;
  cantidad: Decimal;
  afectacionIgv: string;
  grupo: GrupoAfectacion;
}

/** Lo que cuesta una unidad: sin IGV (`valorUnitario`) o con él (`precioUnitario`, SP-17). */
export type ImporteUnitario<Importe> =
  | { valorUnitario: Importe; precioUnitario?: undefined }
  | { precioUnitario: Importe; valorUnitario?: undefined };

export type EntradaLinea = DatosLinea & ImporteUnitario<Decimal>;

export interface LineaCalculada extends DatosLinea {
  orden: number;
  valorUnitario: Decimal;
  valorVenta: Decimal;
  igv: Decimal;
  /** Con IGV, a 4 decimales; igual al valor unitario si la línea no es gravada. */
  precioUnitario: Decimal;
}

const UNO = Decimal.desdeTexto('1', ESCALA_UNITARIO, 'tasa');

type ImportesCalculados = Pick<LineaCalculada, 'valorUnitario' | 'precioUnitario' | 'valorVenta' | 'igv'>;

/** TR-RN-021: valor de venta e IGV redondeados por línea; IGV solo en las gravadas. */
export function calcularLinea(entrada: EntradaLinea, orden: number, tasa: Decimal): LineaCalculada {
  const tasaDeLaLinea = entrada.grupo === 'GRAVADO' ? tasa : Decimal.cero(ESCALA_UNITARIO);
  const importes =
    entrada.precioUnitario === undefined
      ? importesDesdeValor(entrada.cantidad, entrada.valorUnitario, tasaDeLaLinea)
      : importesDesdePrecio(entrada.cantidad, entrada.precioUnitario, tasaDeLaLinea);
  return { ...entrada, orden, ...importes };
}

function importesDesdeValor(cantidad: Decimal, valorUnitario: Decimal, tasa: Decimal): ImportesCalculados {
  const valorVenta = cantidad.multiplicar(valorUnitario, ESCALA_MONTO);
  return {
    valorUnitario,
    precioUnitario: valorUnitario.multiplicar(UNO.sumar(tasa), ESCALA_UNITARIO),
    valorVenta,
    igv: valorVenta.multiplicar(tasa, ESCALA_MONTO),
  };
}

/** SP-17: el importe cobrado manda y el IGV sale por diferencia; así la línea suma siempre lo que pagó el cliente. */
function importesDesdePrecio(cantidad: Decimal, precioUnitario: Decimal, tasa: Decimal): ImportesCalculados {
  const factorConIgv = UNO.sumar(tasa);
  const importe = cantidad.multiplicar(precioUnitario, ESCALA_MONTO);
  const valorVenta = importe.dividir(factorConIgv, ESCALA_MONTO);
  return {
    valorUnitario: precioUnitario.dividir(factorConIgv, ESCALA_UNITARIO),
    precioUnitario,
    valorVenta,
    igv: importe.restar(valorVenta),
  };
}
