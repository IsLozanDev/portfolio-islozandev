import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ESTADOS_MENSAJE, type EstadoMensaje } from '@vitrina/plataforma/notificaciones';
import type { EntregaRegistrada } from '../application/entregar-comprobante.js';
import type { BajaSolicitada, ComprobanteEmitido } from '../application/ports/comprobante.port.js';
import { ESTADOS_SOLICITUD_BAJA, LARGO_MAXIMO_MOTIVO_BAJA, LARGO_MINIMO_MOTIVO_BAJA, VIAS_BAJA } from '../domain/baja/solicitud-baja.js';
import type { LineaVista, VistaComprobante } from '../application/vista-comprobante.js';
import { CODIGOS_LEYENDA } from '../domain/comprobante/leyendas.js';
import { FORMATO_TIPO_CAMBIO } from '../domain/comprobante/tipo-cambio.js';
import { ESTADOS_COMPROBANTE, FORMAS_PAGO, MODOS_ENVIO, MONEDAS, TIPOS_COMPROBANTE, TIPOS_NOTA } from '../domain/comprobante/tipo-comprobante.js';
import { LARGO_MAXIMO_MOTIVO, LARGO_MINIMO_MOTIVO } from '../domain/nota/referencia-nota.js';
import { REGIMENES_IGV } from '../domain/regimen-igv.js';

const MONTO = { type: String, pattern: '^\\d{1,12}(\\.\\d{1,2})?$' } as const;
const UNITARIO = { type: String, pattern: '^\\d{1,10}(\\.\\d{1,4})?$' } as const;
const TIPO_CAMBIO = { type: String, pattern: FORMATO_TIPO_CAMBIO.source } as const;

class CuotaDto {
  @ApiProperty({ ...MONTO, example: '59.00' })
  monto!: string;

  @ApiProperty({ format: 'date', example: '2026-12-24', description: 'Posterior a la fecha de emisión' })
  fecha_vencimiento!: string;
}

class AdquirenteDto {
  @ApiProperty({ example: 'RUC', maxLength: 10, description: 'Código interno de TIPO_DOC_IDENTIDAD: RUC, DNI, CE, PASAPORTE, DOC_0…' })
  tipo_documento!: string;

  @ApiProperty({ example: '20512345671', maxLength: 15 })
  numero!: string;

  @ApiProperty({ example: 'CLIENTE EJEMPLO SAC', maxLength: 200 })
  nombre!: string;

  @ApiPropertyOptional({ format: 'email', maxLength: 254 })
  correo?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Persona de TR-PER; no se valida en este spec' })
  persona_id?: string;
}

class LineaBaseDto {
  @ApiPropertyOptional({ maxLength: 30, example: 'SKU-001' })
  codigo?: string;

  @ApiProperty({ maxLength: 500, example: 'Menú ejecutivo' })
  descripcion!: string;

  @ApiProperty({ maxLength: 3, example: 'NIU', description: 'UNIDAD_MEDIDA (cat. 03)' })
  unidad!: string;

  @ApiProperty({ ...UNITARIO, example: '2', description: 'Mayor que cero' })
  cantidad!: string;

  @ApiProperty({ example: '10', description: 'AFECTACION_IGV (cat. 07): 10 gravado, 20 exonerado, 30 inafecto (operaciones onerosas)' })
  afectacion_igv!: string;
}

class LineaDto extends LineaBaseDto {
  @ApiPropertyOptional({ ...UNITARIO, example: '30.00', description: 'Sin IGV. Obligatorio si no va precio_unitario; con los dos, 400' })
  valor_unitario?: string;

  @ApiPropertyOptional({
    ...UNITARIO,
    example: '35.40',
    description: 'SP-17: con IGV, en lugar de valor_unitario. La línea suma exactamente cantidad × precio y el IGV sale por diferencia',
  })
  precio_unitario?: string;
}

class OrigenDto {
  @ApiProperty({ maxLength: 10, example: 'SAZON' })
  producto!: string;

  @ApiProperty({ maxLength: 100, example: 'venta-8812' })
  id!: string;
}

export class EmitirComprobanteDto {
  @ApiProperty({ enum: TIPOS_COMPROBANTE, example: 'FACTURA' })
  tipo!: string;

  @ApiProperty({ format: 'uuid' })
  empresa_id!: string;

  @ApiProperty({ format: 'uuid' })
  sucursal_id!: string;

  @ApiPropertyOptional({ example: 'F001', description: 'Sin serie, la única activa del tipo en la sucursal; si hay varias, 422 SERIE_AMBIGUA' })
  serie?: string;

  @ApiProperty({ enum: MONEDAS, example: 'PEN' })
  moneda!: string;

  @ApiPropertyOptional({
    ...TIPO_CAMBIO,
    example: '3.750',
    description: 'Spec 119: obligatorio en USD, mayor que 0 y con hasta 3 decimales; en PEN no se envía. Si no, 422 TIPO_CAMBIO_INVALIDO',
  })
  tipo_cambio?: string;

  @ApiProperty({ enum: FORMAS_PAGO, example: 'CONTADO' })
  forma_pago!: string;

  @ApiPropertyOptional({ type: [CuotaDto], description: 'Obligatorias al crédito; deben sumar el total' })
  cuotas?: CuotaDto[];

  @ApiPropertyOptional({ type: AdquirenteDto, description: 'Obligatorio en factura (RUC). Sin él, la boleta va a CLIENTES VARIOS hasta el umbral' })
  adquirente?: AdquirenteDto;

  @ApiProperty({ type: [LineaDto], minItems: 1 })
  lineas!: LineaDto[];

  @ApiPropertyOptional({
    enum: CODIGOS_LEYENDA,
    isArray: true,
    uniqueItems: true,
    description: 'SP-16: cat. 52, operaciones en la Amazonía: 2001 bienes, 2002 servicios. Sin líneas exoneradas, 422 LEYENDA_NO_CORRESPONDE',
  })
  leyendas?: string[];

  @ApiPropertyOptional({ ...MONTO, example: '118.00', description: 'Si difiere del calculado en más de S/ 0,01, 422 TOTAL_NO_COINCIDE' })
  total_esperado?: string;

  @ApiPropertyOptional({ enum: MODOS_ENVIO, default: 'INDIVIDUAL' })
  modo_envio?: string;

  @ApiPropertyOptional({ type: OrigenDto })
  origen?: OrigenDto;
}

/** Spec 54: el cuerpo de `POST …/{id}/notas-credito` y `…/notas-debito`. */
export class EmitirNotaDto {
  @ApiProperty({
    example: '01',
    description: 'NC (cat. 09): 01, 02, 03, 04, 05, 06, 07 o 09; ND (cat. 10): 01, 02 o 03. Los demás → 422 TIPO_NOTA_NO_SOPORTADO',
  })
  tipo_nota!: string;

  @ApiProperty({ minLength: LARGO_MINIMO_MOTIVO, maxLength: LARGO_MAXIMO_MOTIVO, example: 'Anulación de la operación' })
  motivo!: string;

  @ApiPropertyOptional({
    example: 'F001',
    description: 'Una serie activa de la nota en la sucursal del origen, con su letra (F o B). Sin ella, la única; si hay varias, 422 SERIE_AMBIGUA',
  })
  serie?: string;

  @ApiPropertyOptional({
    type: [LineaDto],
    description: 'Obligatorias salvo en las NC 01, 02 y 06, que copian las del origen. NC 03: monto 0. ND: monto mayor que 0',
  })
  lineas?: LineaDto[];

  @ApiPropertyOptional({
    ...TIPO_CAMBIO,
    example: '3.750',
    description: 'Spec 119: solo en una nota en USD; sin él, la nota toma el del comprobante que modifica. En PEN, 422 TIPO_CAMBIO_INVALIDO',
  })
  tipo_cambio?: string;
}

/** De una nota: el comprobante que modifica, el tipo de nota y el motivo. */
class NotaDetalleDto {
  @ApiProperty({ example: '01', description: 'Cat. 09 (NC) o 10 (ND)' })
  tipo_nota!: string;

  @ApiProperty({ example: 'Anulación de la operación' })
  motivo!: string;

  @ApiProperty({ format: 'uuid' })
  comprobante_origen_id!: string;

  @ApiProperty({ example: 'F001-00000100' })
  numero_origen!: string;
}

class TotalesDto {
  @ApiProperty({ example: '100.00' })
  gravado!: string;

  @ApiProperty({ example: '0.00' })
  exonerado!: string;

  @ApiProperty({ example: '0.00' })
  inafecto!: string;

  @ApiProperty({ example: '18.00' })
  igv!: string;

  @ApiProperty({ example: '118.00' })
  total!: string;
}

class AdvertenciaDto {
  @ApiProperty({ example: 'RUC_NO_HABIDO', enum: ['RUC_NO_ACTIVO', 'RUC_NO_HABIDO'] })
  codigo!: string;

  @ApiProperty({ example: 'El RUC del adquirente tiene condición NO HABIDO' })
  mensaje!: string;
}

class ComprobanteBaseDto {
  @ApiProperty({ format: 'uuid' })
  comprobante_id!: string;

  @ApiProperty({ example: 'F001' })
  serie!: string;

  @ApiProperty({ example: 100 })
  numero!: number;

  @ApiProperty({ example: 'F001-00000100' })
  numero_formateado!: string;

  @ApiProperty({ enum: ESTADOS_COMPROBANTE, example: 'PENDIENTE_ENVIO' })
  estado!: string;

  @ApiProperty({ type: TotalesDto })
  totales!: TotalesDto;

  @ApiProperty({ type: [AdvertenciaDto], description: 'TR-RN-019: el RUC no ACTIVO o NO HABIDO no impide emitir' })
  advertencias!: AdvertenciaDto[];
}

export class ComprobanteEmitidoDto extends ComprobanteBaseDto {
  @ApiProperty({ description: 'true si la Idempotency-Key ya se había usado con el mismo contenido (HTTP 200)' })
  repetido!: boolean;
}

export class LineaDetalleDto extends LineaBaseDto {
  @ApiProperty({ example: 1 })
  orden!: number;

  @ApiProperty({ example: '30.0000', description: 'Sin IGV' })
  valor_unitario!: string;

  @ApiProperty({ example: '60.00' })
  valor_venta!: string;

  @ApiProperty({ example: '10.80' })
  igv!: string;

  @ApiProperty({ example: '35.4000', description: 'Con IGV' })
  precio_unitario!: string;
}

class CuotaDetalleDto extends CuotaDto {
  @ApiProperty({ example: 1 })
  numero!: number;
}

/** La respuesta de SUNAT al envío (TR-RF-059, spec 52). */
class RespuestaSunatDto {
  @ApiProperty({ example: '0', nullable: true, description: 'Código del CDR o del fault de SUNAT' })
  codigo!: string | null;

  @ApiProperty({ example: 'La Factura numero F001-00000100, ha sido aceptada', nullable: true })
  descripcion!: string | null;

  @ApiProperty({ type: [String], example: ['4252 - El dato ingresado como atributo @listName es incorrecto'], description: 'Observaciones no bloqueantes del CDR' })
  observaciones!: string[];

  @ApiProperty({ nullable: true, description: 'DigestValue de la firma: lo usa el QR de la representación impresa (spec 53)' })
  hash!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, description: 'XML firmado en TR-ARC; nulo si la subida falló' })
  xml_archivo_id!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, description: 'CDR (ZIP de SUNAT) en TR-ARC; nulo si falló la subida o SUNAT no lo devolvió' })
  cdr_archivo_id!: string | null;

  @ApiProperty({ format: 'date-time' })
  respondido_en!: string;
}

/** Spec 55: la última solicitud de baja del comprobante. */
class BajaDetalleDto {
  @ApiProperty({ enum: ESTADOS_SOLICITUD_BAJA, example: 'SOLICITADA' })
  estado!: string;

  @ApiProperty({ example: 'RUC del adquirente errado' })
  motivo!: string;

  @ApiProperty({ format: 'date-time' })
  solicitada_en!: string;
}

export class SolicitarBajaDto {
  @ApiProperty({ minLength: LARGO_MINIMO_MOTIVO_BAJA, maxLength: LARGO_MAXIMO_MOTIVO_BAJA, example: 'RUC del adquirente errado' })
  motivo!: string;
}

export class BajaSolicitadaDto {
  @ApiProperty({ format: 'uuid' })
  solicitud_id!: string;

  @ApiProperty({ format: 'uuid' })
  comprobante_id!: string;

  @ApiProperty({ enum: VIAS_BAJA, description: 'BAJA: comunicación RA (serie F), se envía al instante; RESUMEN: entra al siguiente resumen diario (serie B)' })
  via!: string;

  @ApiProperty({ enum: ESTADOS_SOLICITUD_BAJA, example: 'SOLICITADA' })
  estado!: string;

  @ApiProperty()
  motivo!: string;

  @ApiProperty({ format: 'date-time' })
  solicitada_en!: string;
}

export function bajaSolicitadaDto(baja: BajaSolicitada): BajaSolicitadaDto {
  return {
    solicitud_id: baja.solicitudId,
    comprobante_id: baja.comprobanteId,
    via: baja.via,
    estado: baja.estado,
    motivo: baja.motivo,
    solicitada_en: baja.solicitadaEn.toISOString(),
  };
}

export class ComprobanteDetalleDto extends ComprobanteBaseDto {
  @ApiProperty({ enum: [...TIPOS_COMPROBANTE, ...TIPOS_NOTA] })
  tipo!: string;

  @ApiProperty({ format: 'uuid' })
  empresa_id!: string;

  @ApiProperty({ format: 'uuid' })
  sucursal_id!: string;

  @ApiProperty({ format: 'date' })
  fecha_emision!: string;

  @ApiProperty({ enum: MONEDAS })
  moneda!: string;

  @ApiProperty({ example: '3.750', nullable: true, description: 'Spec 119: con 3 decimales; null en PEN y en los USD emitidos antes del spec 119' })
  tipo_cambio!: string | null;

  @ApiProperty({ enum: FORMAS_PAGO })
  forma_pago!: string;

  @ApiProperty({ type: AdquirenteDto })
  adquirente!: AdquirenteDto;

  @ApiProperty({ enum: REGIMENES_IGV })
  regimen_igv!: string;

  @ApiProperty({ example: '0.1800', description: 'IGV + IPM aplicada, del catálogo TASA_IGV' })
  tasa_igv!: string;

  @ApiProperty({ enum: MODOS_ENVIO })
  modo_envio!: string;

  @ApiProperty({ type: OrigenDto, nullable: true })
  origen!: OrigenDto | null;

  @ApiProperty({ type: [LineaDetalleDto] })
  lineas!: LineaDetalleDto[];

  @ApiProperty({ enum: CODIGOS_LEYENDA, isArray: true, description: 'SP-16: cat. 52, sin la 1000; vacío si no lleva' })
  leyendas!: string[];

  @ApiProperty({ type: [CuotaDetalleDto] })
  cuotas!: CuotaDetalleDto[];

  @ApiProperty({ format: 'date-time' })
  creado_en!: string;

  @ApiProperty({ type: RespuestaSunatDto, nullable: true, description: 'null mientras el comprobante está PENDIENTE_ENVIO' })
  respuesta!: RespuestaSunatDto | null;

  @ApiProperty({ type: NotaDetalleDto, nullable: true, description: 'Spec 54: solo en una nota de crédito o de débito' })
  nota!: NotaDetalleDto | null;

  @ApiProperty({
    example: '18.00',
    nullable: true,
    description: 'Spec 54: de una factura o boleta, total − notas de crédito + notas de débito (sin las rechazadas). null en una nota',
  })
  saldo!: string | null;

  @ApiProperty({ type: BajaDetalleDto, nullable: true, description: 'Spec 55: la última solicitud de baja; null si nunca se pidió' })
  baja!: BajaDetalleDto | null;
}

export function comprobanteEmitidoDto(emitido: ComprobanteEmitido): ComprobanteEmitidoDto {
  return {
    comprobante_id: emitido.comprobanteId,
    serie: emitido.serie,
    numero: emitido.numero,
    numero_formateado: emitido.numeroFormateado,
    estado: emitido.estado,
    totales: { ...emitido.totales },
    advertencias: emitido.advertencias.map((advertencia) => ({ ...advertencia })),
    repetido: emitido.repetido,
  };
}

export function lineaDetalleDto(linea: LineaVista): LineaDetalleDto {
  return {
    orden: linea.orden,
    ...(linea.codigo !== null && { codigo: linea.codigo }),
    descripcion: linea.descripcion,
    unidad: linea.unidad,
    cantidad: linea.cantidad,
    valor_unitario: linea.valorUnitario,
    afectacion_igv: linea.afectacionIgv,
    valor_venta: linea.valorVenta,
    igv: linea.igv,
    precio_unitario: linea.precioUnitario,
  };
}

export function comprobanteDetalleDto(vista: VistaComprobante): ComprobanteDetalleDto {
  const { adquirente } = vista;
  return {
    comprobante_id: vista.comprobanteId,
    tipo: vista.tipo,
    empresa_id: vista.empresaId,
    sucursal_id: vista.sucursalId,
    serie: vista.serie,
    numero: vista.numero,
    numero_formateado: vista.numeroFormateado,
    fecha_emision: vista.fechaEmision,
    moneda: vista.moneda,
    tipo_cambio: vista.tipoCambio,
    forma_pago: vista.formaPago,
    adquirente: {
      tipo_documento: adquirente.tipoDocumento,
      numero: adquirente.numero,
      nombre: adquirente.nombre,
      ...(adquirente.correo !== null && { correo: adquirente.correo }),
      ...(adquirente.personaId !== null && { persona_id: adquirente.personaId }),
    },
    regimen_igv: vista.regimenIgv,
    tasa_igv: vista.tasaIgv,
    totales: { ...vista.totales },
    modo_envio: vista.modoEnvio,
    estado: vista.estado,
    advertencias: vista.advertencias.map((advertencia) => ({ ...advertencia })),
    origen: vista.origen && { ...vista.origen },
    lineas: vista.lineas.map(lineaDetalleDto),
    leyendas: [...vista.leyendas],
    cuotas: vista.cuotas.map((cuota) => ({ numero: cuota.numero, monto: cuota.monto, fecha_vencimiento: cuota.fechaVencimiento })),
    creado_en: vista.creadoEn.toISOString(),
    respuesta: vista.respuesta && {
      codigo: vista.respuesta.codigo,
      descripcion: vista.respuesta.descripcion,
      observaciones: [...vista.respuesta.observaciones],
      hash: vista.respuesta.hash,
      xml_archivo_id: vista.respuesta.xmlArchivoId,
      cdr_archivo_id: vista.respuesta.cdrArchivoId,
      respondido_en: vista.respuesta.respondidoEn.toISOString(),
    },
    nota: vista.nota && {
      tipo_nota: vista.nota.tipoNota,
      motivo: vista.nota.motivo,
      comprobante_origen_id: vista.nota.comprobanteOrigenId,
      numero_origen: vista.nota.numeroOrigen,
    },
    saldo: vista.saldo,
    baja: vista.baja && { estado: vista.baja.estado, motivo: vista.baja.motivo, solicitada_en: vista.baja.solicitadaEn.toISOString() },
  };
}

/** A4 (spec 53): URL firmada de TR-ARC que descarga `F001-00000123.pdf` (TR-RN-027). */
export class RepresentacionUrlDto {
  @ApiProperty({ example: 'https://xyz.supabase.co/storage/v1/object/sign/arc/...?token=...' })
  url!: string;

  @ApiProperty({ format: 'date-time', description: 'A los 900 s o antes' })
  expira_en!: string;
}

export function representacionUrlDto(url: string, expiraEn: Date): RepresentacionUrlDto {
  return { url, expira_en: expiraEn.toISOString() };
}

export class EntregarComprobanteDto {
  @ApiPropertyOptional({
    format: 'email',
    maxLength: 254,
    description: 'Si viene, se manda a este correo y el comprobante no cambia; sin él, al correo o a la persona del adquirente',
  })
  correo?: string;
}

export class EntregaRegistradaDto {
  @ApiProperty({ format: 'uuid' })
  entrega_id!: string;

  @ApiProperty({ format: 'uuid', description: 'El mensaje de TR-NOT que lleva el correo' })
  mensaje_id!: string;

  @ApiProperty({
    enum: ESTADOS_MENSAJE,
    example: 'ENCOLADO',
    description: 'El estado del mensaje en TR-NOT: DESCARTADO si el destinatario se dio de baja del canal (TR-RN-025)',
  })
  estado!: EstadoMensaje;
}

export function entregaRegistradaDto(entrega: EntregaRegistrada): EntregaRegistradaDto {
  return { entrega_id: entrega.entregaId, mensaje_id: entrega.mensajeId, estado: entrega.estado };
}
