import { Comprobante, prepararEmision, type DatosEmision } from '../../src/domain/comprobante/comprobante.js';
import { Decimal, ESCALA_TASA, ESCALA_UNITARIO, monto } from '../../src/domain/comprobante/dinero.js';
import type { EntradaLinea, GrupoAfectacion } from '../../src/domain/comprobante/linea-comprobante.js';
import type { EstadoFinal } from '../../src/domain/comprobante/tipo-comprobante.js';
import type { DatosEmisor } from '../../src/domain/emisor-documento.js';
import { prepararNota, type DatosNota } from '../../src/domain/nota/preparar-nota.js';
import type { NotaDelOrigen } from '../../src/domain/nota/saldo.js';

/** TR-CA-136: F001 en 99, factura a RUC con dos líneas de S/ 100,00 de valor de venta. */
export const RUC_ADQUIRENTE = '20512345671';
export const FECHA = '2026-11-24';
export const EMPRESA: DatosEmisor = {
  ruc: '20601234561',
  razonSocial: 'RESTAURANTE EL SAZON SAC',
  nombreComercial: 'EL SAZON',
  domicilioFiscal: 'AV. LARCO 123, MIRAFLORES',
  ubigeo: '150122',
};
export const ESTABLECIMIENTO = '0001';
/** Spec 119: en USD la emisión exige el tipo de cambio. */
export const EN_DOLARES: Pick<DatosEmision, 'moneda' | 'tipoCambio'> = { moneda: 'USD', tipoCambio: Decimal.desdeTexto('3.750', 3, 'tipo_cambio') };
const AFECTACION_POR_GRUPO: Record<GrupoAfectacion, string> = { GRAVADO: '10', EXONERADO: '20', INAFECTO: '30' };

export function linea(cantidad: string, valorUnitario: string, grupo: GrupoAfectacion = 'GRAVADO'): EntradaLinea {
  return {
    codigo: 'P-1',
    descripcion: 'Lomo saltado',
    unidad: 'NIU',
    cantidad: Decimal.desdeTexto(cantidad, ESCALA_UNITARIO, 'cantidad'),
    valorUnitario: Decimal.desdeTexto(valorUnitario, ESCALA_UNITARIO, 'valorUnitario'),
    afectacionIgv: AFECTACION_POR_GRUPO[grupo],
    grupo,
  };
}

/** SP-17: la línea con el precio que incluye IGV. */
export function lineaConPrecio(cantidad: string, precioUnitario: string, grupo: GrupoAfectacion = 'GRAVADO'): EntradaLinea {
  const { codigo, descripcion, unidad, afectacionIgv, cantidad: cantidadDecimal } = linea(cantidad, '0', grupo);
  return {
    codigo,
    descripcion,
    unidad,
    afectacionIgv,
    grupo,
    cantidad: cantidadDecimal,
    precioUnitario: Decimal.desdeTexto(precioUnitario, ESCALA_UNITARIO, 'precioUnitario'),
  };
}

export function comprobante(cambios: Partial<DatosEmision> = {}, numero = 100): Comprobante {
  const datos: DatosEmision = {
    id: '0193f3a0-0000-7000-8000-0000000000c1',
    tenantId: 't',
    empresaId: 'e',
    sucursalId: 's',
    emisorId: 'em',
    tipo: 'FACTURA',
    serie: 'F001',
    fechaEmision: FECHA,
    moneda: 'PEN',
    tipoCambio: null,
    formaPago: 'CONTADO',
    cuotas: [],
    adquirente: { tipoDocumento: 'RUC', numero: RUC_ADQUIRENTE, nombre: 'CLIENTE SAC', correo: null, personaId: null },
    lineas: [linea('1', '60'), linea('4', '10')],
    leyendas: [],
    totalEsperado: null,
    modoEnvio: 'INDIVIDUAL',
    origen: null,
    claveIdempotencia: 'clave',
    huellaSolicitud: 'a'.repeat(64),
    advertencias: [],
    regimenIgv: 'GENERAL',
    tasaIgv: Decimal.desdeTexto('0.18', ESCALA_TASA, 'tasa'),
    umbralBoleta: monto('700', 'umbral'),
    creadoPor: null,
    creadoEn: new Date(`${FECHA}T15:04:05Z`),
    ...cambios,
  };
  return Comprobante.emitir(prepararEmision(datos), numero);
}

/** El comprobante con la respuesta de SUNAT y sin eventos pendientes: listo para ser origen de una nota (spec 54). */
export function respondido(origen: Comprobante, resultado: EstadoFinal = 'ACEPTADO'): Comprobante {
  origen.registrarRespuesta(
    { resultado, codigo: '0', descripcion: 'Aceptada', observaciones: [], hash: 'hash-origen' },
    { xmlArchivoId: null, cdrArchivoId: null },
    new Date(`${FECHA}T16:00:00Z`),
  );
  origen.extraerEventos();
  return origen;
}

export function datosNota(cambios: Partial<DatosNota> = {}): DatosNota {
  return {
    id: '0193f3a0-0000-7000-8000-0000000000d1',
    tenantId: 't',
    emisorId: 'em',
    tipo: 'NOTA_CREDITO',
    serie: 'F001',
    fechaEmision: FECHA,
    tipoNota: '01',
    motivo: 'Anulación de la operación',
    lineas: null,
    moneda: null,
    tipoCambio: null,
    origen: null,
    claveIdempotencia: 'clave-nota',
    huellaSolicitud: 'b'.repeat(64),
    creadoPor: null,
    creadoEn: new Date(`${FECHA}T17:04:05Z`),
    ...cambios,
  };
}

/** TR-CA-142 por defecto: NC 01 sobre la F001-00000100 aceptada por S/ 118,00. */
export function nota(cambios: Partial<DatosNota> = {}, origen = respondido(comprobante()), previas: NotaDelOrigen[] = [], numero = 1): Comprobante {
  return Comprobante.emitirNota(prepararNota(datosNota(cambios), origen, previas), numero);
}
