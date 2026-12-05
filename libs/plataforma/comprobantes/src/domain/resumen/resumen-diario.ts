import type { DomainEvent } from '@vitrina/plataforma/kernel';
import {
  EnvioAsincrono,
  PREFIJOS_ENVIO_ASINCRONO,
  propsIniciales,
  type DatosNuevoEnvioAsincrono,
  type EnvioAsincronoProps,
  type RespuestaEnvioAsincronoFinal,
} from '../envio-asincrono.js';
import { resumenAceptado, resumenRechazado, type ResumenRespondidoEvento } from '../eventos-fe.js';
import type { CandidatoResumen, ItemResumen } from './item-resumen.js';

/** SUNAT admite hasta 500 líneas por resumen (RS 244-2019/SUNAT, anexo de SummaryDocuments). */
export const MAXIMO_ITEMS_POR_RESUMEN = 500;

export interface ResumenDiarioProps extends EnvioAsincronoProps {
  items: ItemResumen[];
}

/** Los ítems de un resumen por crear: todos de la misma fecha de emisión. */
export interface LoteResumen {
  fechaEmision: string;
  items: ItemResumen[];
}

/**
 * Un resumen por fecha de emisión; con más de 500 ítems se parte en varios, cada uno con su correlativo. Las fechas
 * van de la más antigua a la más reciente y los ítems conservan el orden en que llegaron.
 */
export function agruparEnLotes(candidatos: readonly CandidatoResumen[], maximo = MAXIMO_ITEMS_POR_RESUMEN): LoteResumen[] {
  const porFecha = new Map<string, ItemResumen[]>();
  for (const { fechaEmision, comprobanteId, accion } of candidatos) {
    porFecha.set(fechaEmision, [...(porFecha.get(fechaEmision) ?? []), { comprobanteId, accion }]);
  }
  const lotes: LoteResumen[] = [];
  for (const fechaEmision of [...porFecha.keys()].sort()) {
    const items = porFecha.get(fechaEmision) ?? [];
    for (let inicio = 0; inicio < items.length; inicio += maximo) lotes.push({ fechaEmision, items: items.slice(inicio, inicio + maximo) });
  }
  return lotes;
}

/** TR-RF-057: el resumen diario (RC) de las boletas y sus notas de un emisor y una fecha de emisión. */
export class ResumenDiario extends EnvioAsincrono {
  private eventos: DomainEvent[] = [];

  private constructor(private readonly propsResumen: ResumenDiarioProps) {
    super(propsResumen);
  }

  static reconstituir(props: ResumenDiarioProps): ResumenDiario {
    return new ResumenDiario({ ...props, items: [...props.items] });
  }

  static crear(datos: DatosNuevoEnvioAsincrono, items: readonly ItemResumen[], ahora: Date): ResumenDiario {
    if (items.length === 0 || items.length > MAXIMO_ITEMS_POR_RESUMEN) {
      throw new RangeError(`Un resumen lleva de 1 a ${MAXIMO_ITEMS_POR_RESUMEN} ítems; llegaron ${items.length}`);
    }
    return new ResumenDiario({ ...propsIniciales(PREFIJOS_ENVIO_ASINCRONO.resumen, datos, ahora), items: [...items] });
  }

  get items(): readonly ItemResumen[] {
    return this.propsResumen.items;
  }

  /** Levanta `fe.resumen.aceptado` o `fe.resumen.rechazado` (TR-CA-147). */
  override registrarRespuesta(respuesta: RespuestaEnvioAsincronoFinal, ahora: Date): void {
    super.registrarRespuesta(respuesta, ahora);
    const { version } = this.props;
    const carga = this.cargaRespuesta();
    this.eventos.push(respuesta.aceptado ? resumenAceptado(version, carga, ahora) : resumenRechazado(version, carga, ahora));
  }

  override extraerEventos(): DomainEvent[] {
    const pendientes = this.eventos;
    this.eventos = [];
    return pendientes;
  }

  private cargaRespuesta(): ResumenRespondidoEvento {
    const { id, emisorId, empresaId, identificador, fechaEmision, codigoRespuesta, descripcionRespuesta, cdrArchivoId } = this.props;
    return {
      resumen_id: id,
      emisor_id: emisorId,
      empresa_id: empresaId,
      identificador,
      fecha_emision: fechaEmision,
      comprobantes: this.propsResumen.items.length,
      codigo_respuesta: codigoRespuesta,
      descripcion_respuesta: descripcionRespuesta,
      cdr_archivo_id: cdrArchivoId,
    };
  }
}
