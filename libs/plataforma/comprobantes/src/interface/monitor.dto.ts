import { ApiProperty } from '@nestjs/swagger';
import type { TotalesPorEstado } from '../application/monitor/contar-comprobantes-por-estado.js';
import type { DetalleMonitorConSaldo } from '../application/monitor/consultar-comprobante-monitor.js';
import type { ListadoMonitor } from '../application/monitor/listar-comprobantes-monitor.js';
import type { ReenvioSolicitado } from '../application/monitor/reenviar-comprobante.js';
import type { ComprobanteMonitor, IntentoMonitor } from '../application/ports/lectura-monitor.js';
import { ESTADOS_COMPROBANTE, formatearNumero, MODOS_ENVIO, MONEDAS } from '../domain/comprobante/tipo-comprobante.js';
import { TIPOS_MONITOR } from '../domain/monitor/filtro-monitor.js';
import { LineaDetalleDto, lineaDetalleDto } from './comprobantes.dto.js';

class AdquirenteMonitorDto {
  @ApiProperty({ example: 'RUC' })
  tipo_documento!: string;

  @ApiProperty({ example: '20512345671' })
  numero!: string;

  @ApiProperty({ example: 'CLIENTE EJEMPLO SAC' })
  nombre!: string;
}

export class ComprobanteMonitorDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: TIPOS_MONITOR, example: '01', description: 'Código SUNAT (cat. 01)' })
  tipo!: string;

  @ApiProperty({ example: 'F001-00000123' })
  numero!: string;

  @ApiProperty({ format: 'date' })
  fecha_emision!: string;

  @ApiProperty({ format: 'uuid' })
  sucursal_id!: string;

  @ApiProperty({ type: AdquirenteMonitorDto })
  adquirente!: AdquirenteMonitorDto;

  @ApiProperty({ example: '118.00' })
  total!: string;

  @ApiProperty({ enum: MONEDAS })
  moneda!: string;

  @ApiProperty({ enum: ESTADOS_COMPROBANTE })
  estado!: string;

  @ApiProperty({ enum: MODOS_ENVIO })
  modo_envio!: string;

  @ApiProperty({ nullable: true, example: '2335', description: 'Código del CDR o del fault de SUNAT' })
  codigo_respuesta!: string | null;

  @ApiProperty({ nullable: true })
  descripcion_respuesta!: string | null;

  @ApiProperty({ description: 'Intentos de envío registrados' })
  intentos!: number;

  @ApiProperty({ description: 'Pasó el plazo de envío del calendario de reintentos (spec 56)' })
  vencido!: boolean;
}

export class ListadoMonitorDto {
  @ApiProperty({ type: [ComprobanteMonitorDto] })
  items!: ComprobanteMonitorDto[];

  @ApiProperty()
  total!: number;
}

export class TotalesMonitorDto {
  @ApiProperty({ example: 2 })
  PENDIENTE_ENVIO!: number;

  @ApiProperty({ example: 0 })
  ENVIADO!: number;

  @ApiProperty({ example: 120 })
  ACEPTADO!: number;

  @ApiProperty({ example: 4 })
  ACEPTADO_CON_OBSERVACIONES!: number;

  @ApiProperty({ example: 3 })
  RECHAZADO!: number;

  @ApiProperty({ example: 1 })
  ANULADO!: number;
}

class IntentoMonitorDto {
  @ApiProperty({ example: 1 })
  intento!: number;

  @ApiProperty({ example: 'ERROR_TECNICO' })
  resultado!: string;

  @ApiProperty({ nullable: true })
  codigo!: string | null;

  @ApiProperty({ nullable: true })
  descripcion!: string | null;

  @ApiProperty({ format: 'date-time' })
  enviado_en!: string;

  @ApiProperty({ nullable: true })
  duracion_ms!: number | null;
}

export class ComprobanteMonitorDetalleDto extends ComprobanteMonitorDto {
  @ApiProperty({ type: [String], description: 'Observaciones no bloqueantes del CDR' })
  observaciones!: string[];

  @ApiProperty({ format: 'date-time', nullable: true })
  respondido_en!: string | null;

  @ApiProperty({ description: 'Hay XML firmado en TR-ARC: se descarga con GET {id}/xml' })
  tiene_xml!: boolean;

  @ApiProperty({ description: 'Hay CDR en TR-ARC: se descarga con GET {id}/cdr' })
  tiene_cdr!: boolean;

  @ApiProperty({ type: [IntentoMonitorDto], description: 'Del más antiguo al más reciente' })
  intentos_envio!: IntentoMonitorDto[];

  @ApiProperty({ format: 'date-time', nullable: true, description: 'Próximo reintento del calendario, si sigue pendiente' })
  proximo_intento_en!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, description: 'Plazo de envío a SUNAT, si entró al calendario' })
  vence_envio_en!: string | null;

  @ApiProperty({ type: [LineaDetalleDto], description: 'Spec 58b: las líneas del comprobante por orden, para armar una nota de crédito' })
  lineas!: LineaDetalleDto[];

  @ApiProperty({
    example: '18.00',
    nullable: true,
    description: 'Spec 58b: de una factura o boleta, total − notas de crédito + notas de débito (sin las rechazadas). null en una nota',
  })
  saldo!: string | null;

  @ApiProperty({ example: '0.1800', description: 'Spec 58b: IGV + IPM aplicada, para la vista previa del total de una nota' })
  tasa_igv!: string;
}

export class ReenvioSolicitadoDto {
  @ApiProperty({ format: 'uuid' })
  comprobante_id!: string;

  @ApiProperty({ description: 'Intentos de envío registrados antes de este reenvío' })
  intentos!: number;
}

const fechaIso = (instante: Date | null): string | null => instante?.toISOString() ?? null;

export function comprobanteMonitorDto(comprobante: ComprobanteMonitor): ComprobanteMonitorDto {
  return {
    id: comprobante.id,
    tipo: comprobante.tipo,
    numero: formatearNumero(comprobante.serie, comprobante.numero),
    fecha_emision: comprobante.fechaEmision,
    sucursal_id: comprobante.sucursalId,
    adquirente: { tipo_documento: comprobante.adquirente.tipoDocumento, numero: comprobante.adquirente.numero, nombre: comprobante.adquirente.nombre },
    total: comprobante.total,
    moneda: comprobante.moneda,
    estado: comprobante.estado,
    modo_envio: comprobante.modoEnvio,
    codigo_respuesta: comprobante.codigoRespuesta,
    descripcion_respuesta: comprobante.descripcionRespuesta,
    intentos: comprobante.intentos,
    vencido: comprobante.vencido,
  };
}

export function listadoMonitorDto({ items, total }: ListadoMonitor): ListadoMonitorDto {
  return { items: items.map(comprobanteMonitorDto), total };
}

export function totalesMonitorDto(totales: TotalesPorEstado): TotalesMonitorDto {
  return { ...totales };
}

function intentoMonitorDto(intento: IntentoMonitor): IntentoMonitorDto {
  return {
    intento: intento.intento,
    resultado: intento.resultado,
    codigo: intento.codigo,
    descripcion: intento.descripcion,
    enviado_en: intento.enviadoEn.toISOString(),
    duracion_ms: intento.duracionMs,
  };
}

export function comprobanteMonitorDetalleDto(detalle: DetalleMonitorConSaldo): ComprobanteMonitorDetalleDto {
  return {
    ...comprobanteMonitorDto(detalle),
    observaciones: detalle.observaciones,
    respondido_en: fechaIso(detalle.respondidoEn),
    tiene_xml: detalle.xmlArchivoId !== null,
    tiene_cdr: detalle.cdrArchivoId !== null,
    intentos_envio: detalle.intentosEnvio.map(intentoMonitorDto),
    proximo_intento_en: fechaIso(detalle.proximoIntentoEn),
    vence_envio_en: fechaIso(detalle.venceEnvioEn),
    lineas: detalle.lineas.map(lineaDetalleDto),
    saldo: detalle.saldo,
    tasa_igv: detalle.tasaIgv,
  };
}

export function reenvioSolicitadoDto({ comprobanteId, intentos }: ReenvioSolicitado): ReenvioSolicitadoDto {
  return { comprobante_id: comprobanteId, intentos };
}
