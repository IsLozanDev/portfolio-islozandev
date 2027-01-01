import type { Adquirente } from '../domain/comprobante/adquirente.js';
import { Decimal, ESCALA_UNITARIO, monto } from '../domain/comprobante/dinero.js';
import { huellaDeSolicitud } from '../domain/comprobante/huella-solicitud.js';
import type { CodigoLeyenda } from '../domain/comprobante/leyendas.js';
import type { Cuota } from '../domain/comprobante/reglas-factura.js';
import type { ImporteUnitario } from '../domain/comprobante/linea-comprobante.js';
import { tipoCambioDesdeTexto } from '../domain/comprobante/tipo-cambio.js';
import { MODO_ENVIO_POR_DEFECTO, type ModoEnvio } from '../domain/comprobante/tipo-comprobante.js';
import { DatosComprobanteInvalidosError } from '../domain/errores.js';
import type { EmitirComprobanteComando, LineaComando } from './ports/comprobante.port.js';

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

interface DatosLineaSolicitada {
  codigo: string | null;
  descripcion: string;
  unidad: string;
  cantidad: Decimal;
  afectacionIgv: string;
}

export type LineaSolicitada = DatosLineaSolicitada & ImporteUnitario<Decimal>;

/** El comando con sus montos ya parseados y los opcionales resueltos; `huella` identifica su contenido. */
export interface SolicitudEmision {
  comando: EmitirComprobanteComando;
  cuotas: Cuota[];
  adquirente: Adquirente | null;
  lineas: LineaSolicitada[];
  /** En orden de código. */
  leyendas: CodigoLeyenda[];
  totalEsperado: Decimal | null;
  modoEnvio: ModoEnvio;
  tipoCambio: Decimal | null;
  huella: string;
}

const CAMPO_TIPO_CAMBIO = 'tipoCambio';

/** Spec 119: el texto del llamador con su escala; null si no lo envió. */
export function tipoCambioSolicitado(texto: string | undefined): Decimal | null {
  return texto === undefined ? null : tipoCambioDesdeTexto(texto, CAMPO_TIPO_CAMBIO);
}

/** Solo si vino: las solicitudes de antes del spec 119 conservan su huella y su reintento sigue siendo idempotente. */
export function tipoCambioEnHuella(tipoCambio: Decimal | null): { tipoCambio?: string } {
  return tipoCambio === null ? {} : { tipoCambio: tipoCambio.aTexto() };
}

/** Solo si vinieron, como el tipo de cambio: las solicitudes de antes de SP-16 conservan su huella. */
function leyendasEnHuella(leyendas: CodigoLeyenda[]): { leyendas?: CodigoLeyenda[] } {
  return leyendas.length === 0 ? {} : { leyendas };
}

function exigirFecha(texto: string, campo: string): string {
  const valida = FECHA_ISO.test(texto) && new Date(`${texto}T00:00:00Z`).toISOString().startsWith(texto);
  if (!valida) throw new DatosComprobanteInvalidosError(`${campo}: «${texto}» no es una fecha YYYY-MM-DD`);
  return texto;
}

export function lineaSolicitada(linea: LineaComando, indice: number): LineaSolicitada {
  const campo = `lineas.${indice}`;
  return {
    codigo: linea.codigo ?? null,
    descripcion: linea.descripcion,
    unidad: linea.unidad,
    cantidad: Decimal.desdeTexto(linea.cantidad, ESCALA_UNITARIO, `${campo}.cantidad`),
    ...importeSolicitado(linea, campo),
    afectacionIgv: linea.afectacionIgv,
  };
}

function importeSolicitado({ valorUnitario, precioUnitario }: LineaComando, campo: string): ImporteUnitario<Decimal> {
  if (valorUnitario !== undefined && precioUnitario === undefined) {
    return { valorUnitario: Decimal.desdeTexto(valorUnitario, ESCALA_UNITARIO, `${campo}.valorUnitario`) };
  }
  if (precioUnitario !== undefined && valorUnitario === undefined) {
    return { precioUnitario: Decimal.desdeTexto(precioUnitario, ESCALA_UNITARIO, `${campo}.precioUnitario`) };
  }
  throw new DatosComprobanteInvalidosError(`${campo}: lleva valorUnitario o precioUnitario, y solo uno`);
}

/** Solo el importe que se envió: las líneas con valor unitario conservan la huella de antes de SP-17. */
export function lineaEnHuella(linea: LineaSolicitada): object {
  const { cantidad, valorUnitario, precioUnitario, ...datos } = linea;
  const importe = precioUnitario === undefined ? { valorUnitario: valorUnitario.aTexto() } : { precioUnitario: precioUnitario.aTexto() };
  return { ...datos, cantidad: cantidad.aTexto(), ...importe };
}

function adquirenteSolicitado(comando: EmitirComprobanteComando): Adquirente | null {
  const { adquirente } = comando;
  if (!adquirente) return null;
  return {
    tipoDocumento: adquirente.tipoDocumento,
    numero: adquirente.numero.trim(),
    nombre: adquirente.nombre.trim(),
    correo: adquirente.correo ?? null,
    personaId: adquirente.personaId ?? null,
  };
}

/** Montos con su escala y opcionales en null: «100» y «100.00» dan la misma huella. */
function huellaDe(comando: EmitirComprobanteComando, solicitud: Omit<SolicitudEmision, 'huella' | 'comando'>): string {
  return huellaDeSolicitud({
    tipo: comando.tipo,
    empresaId: comando.empresaId,
    sucursalId: comando.sucursalId,
    serie: comando.serie ?? null,
    moneda: comando.moneda,
    formaPago: comando.formaPago,
    cuotas: solicitud.cuotas.map((cuota) => ({ monto: cuota.monto.aTexto(), fechaVencimiento: cuota.fechaVencimiento })),
    adquirente: solicitud.adquirente && { ...solicitud.adquirente },
    lineas: solicitud.lineas.map(lineaEnHuella),
    totalEsperado: solicitud.totalEsperado?.aTexto() ?? null,
    modoEnvio: solicitud.modoEnvio,
    origen: comando.origen ? { ...comando.origen } : null,
    ...tipoCambioEnHuella(solicitud.tipoCambio),
    ...leyendasEnHuella(solicitud.leyendas),
  });
}

/** DatosComprobanteInvalidosError (400) si un monto o una fecha no tienen formato. */
export function normalizarSolicitud(comando: EmitirComprobanteComando): SolicitudEmision {
  const partes = {
    cuotas: (comando.cuotas ?? []).map((cuota, indice) => ({
      numero: indice + 1,
      monto: monto(cuota.monto, `cuotas.${indice}.monto`),
      fechaVencimiento: exigirFecha(cuota.fechaVencimiento, `cuotas.${indice}.fechaVencimiento`),
    })),
    adquirente: adquirenteSolicitado(comando),
    lineas: comando.lineas.map(lineaSolicitada),
    leyendas: [...new Set(comando.leyendas)].sort(),
    totalEsperado: comando.totalEsperado === undefined ? null : monto(comando.totalEsperado, 'totalEsperado'),
    modoEnvio: comando.modoEnvio ?? MODO_ENVIO_POR_DEFECTO,
    tipoCambio: tipoCambioSolicitado(comando.tipoCambio),
  };
  return { comando, ...partes, huella: huellaDe(comando, partes) };
}
