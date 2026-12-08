import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import type { ListadoSolicitudesArcoConPlazo } from '../application/arco/listar-solicitudes-arco.js';
import type { SolicitudArcoConPlazo } from '../application/arco/plazo-restante.js';
import {
  CANALES_ARCO,
  DERECHOS_ARCO,
  ESTADOS_ARCO,
  LONGITUD_MAXIMA_CORREO_TITULAR,
  LONGITUD_MAXIMA_DESCRIPCION_ARCO,
  LONGITUD_MAXIMA_DOCUMENTO_TITULAR,
  LONGITUD_MAXIMA_NOMBRE_TITULAR,
  LONGITUD_MINIMA_DESCRIPCION_ARCO,
  TIPOS_DOCUMENTO_TITULAR,
  UMBRALES_ALERTA_ARCO,
} from '../domain/arco/derechos-arco.js';
import type { PedidoArco, SolicitudArco } from '../domain/arco/solicitud-arco.js';

const TAMANO_PAGINA_DEFECTO = 20;
const TAMANO_PAGINA_MAXIMO = 100;
const BOOLEANOS_DE_CONSULTA = { true: true, false: false } as const;

export const EsquemaListarSolicitudesArco = z.object({
  estado: z.enum(ESTADOS_ARCO).optional(),
  derecho: z.enum(DERECHOS_ARCO).optional(),
  vencidas: z
    .enum(['true', 'false'])
    .transform((texto) => BOOLEANOS_DE_CONSULTA[texto])
    .optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(TAMANO_PAGINA_MAXIMO).default(TAMANO_PAGINA_DEFECTO),
});

export const EsquemaIdSolicitudArco = z.object({ id: z.uuid() });

/** Los largos mínimos y el correo según el canal los valida el dominio (422); aquí, forma y topes (400). */
export const EsquemaRegistrarSolicitudArco = z.object({
  id: z.uuid(),
  derecho: z.enum(DERECHOS_ARCO),
  descripcion: z.string().max(LONGITUD_MAXIMA_DESCRIPCION_ARCO),
  canal: z.enum(CANALES_ARCO),
  recibida_en: z.iso.date().optional(),
  titular: z.object({
    tipo_documento: z.enum(TIPOS_DOCUMENTO_TITULAR),
    numero_documento: z.string().max(LONGITUD_MAXIMA_DOCUMENTO_TITULAR),
    nombre: z.string().max(LONGITUD_MAXIMA_NOMBRE_TITULAR),
    correo: z.email().max(LONGITUD_MAXIMA_CORREO_TITULAR).nullable().default(null),
  }),
  /** Sin él, el dominio responde 422 DOCUMENTO_IDENTIDAD_INVALIDO (TR-CA-218). */
  documento_archivo_id: z.uuid().nullable().default(null),
});
export type CuerpoRegistrarSolicitudArco = z.infer<typeof EsquemaRegistrarSolicitudArco>;

/** `recibidaEn` llega ya resuelta: sin fecha en el cuerpo, hoy en Perú. */
export function pedidoArcoDesde(cuerpo: CuerpoRegistrarSolicitudArco, recibidaEn: string): PedidoArco {
  return {
    id: cuerpo.id,
    derecho: cuerpo.derecho,
    descripcion: cuerpo.descripcion,
    canal: cuerpo.canal,
    recibidaEn,
    titular: {
      tipoDocumento: cuerpo.titular.tipo_documento,
      numeroDocumento: cuerpo.titular.numero_documento,
      nombre: cuerpo.titular.nombre,
      correo: cuerpo.titular.correo,
    },
    documentoArchivoId: cuerpo.documento_archivo_id,
  };
}

export class TitularArcoDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO_TITULAR })
  tipo_documento!: string;

  @ApiProperty({ maxLength: LONGITUD_MAXIMA_DOCUMENTO_TITULAR })
  numero_documento!: string;

  @ApiProperty({ maxLength: LONGITUD_MAXIMA_NOMBRE_TITULAR })
  nombre!: string;

  @ApiPropertyOptional({ type: String, format: 'email', nullable: true, description: 'Obligatorio en canal CORREO' })
  correo!: string | null;
}

export class RegistrarSolicitudArcoDto {
  @ApiProperty({ format: 'uuid', description: 'Lo genera el cliente: el mismo con que subió el documento a ARC (entidad aud.solicitud_arco)' })
  id!: string;

  @ApiProperty({ enum: DERECHOS_ARCO })
  derecho!: string;

  @ApiProperty({ minLength: LONGITUD_MINIMA_DESCRIPCION_ARCO, maxLength: LONGITUD_MAXIMA_DESCRIPCION_ARCO })
  descripcion!: string;

  @ApiProperty({ enum: CANALES_ARCO })
  canal!: string;

  @ApiPropertyOptional({ format: 'date', description: 'Cuándo llegó el pedido; no futura. Por defecto, hoy en hora de Perú' })
  recibida_en?: string;

  @ApiProperty({ type: TitularArcoDto })
  titular!: TitularArcoDto;

  @ApiProperty({ format: 'uuid', description: 'Archivo DOCUMENTO_IDENTIDAD de esta solicitud, ya DISPONIBLE' })
  documento_archivo_id!: string;
}

export class AlertaArcoDto {
  @ApiProperty({ enum: UMBRALES_ALERTA_ARCO, description: 'Porcentaje del plazo' })
  umbral!: number;

  @ApiProperty({ format: 'date-time' })
  emitida_en!: string;
}

/** Lo que devuelve el registro: número, vencimiento y fechas de alerta. */
export class SolicitudArcoRegistradaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ARCO-2026-00012' })
  numero!: string;

  @ApiProperty({ enum: DERECHOS_ARCO })
  derecho!: string;

  @ApiProperty({ enum: CANALES_ARCO })
  canal!: string;

  @ApiProperty({ enum: ESTADOS_ARCO })
  estado!: string;

  @ApiProperty({ format: 'date' })
  recibida_en!: string;

  @ApiProperty({ description: 'Días hábiles del plazo, copiados del parámetro al registrar' })
  plazo_dias_habiles!: number;

  @ApiProperty({ format: 'date', description: 'Último día hábil para responder' })
  vence_en!: string;

  @ApiProperty({ format: 'date' })
  alerta_50_en!: string;

  @ApiProperty({ format: 'date' })
  alerta_80_en!: string;

  @ApiProperty({ format: 'date-time' })
  creado_en!: string;
}

export class SolicitudArcoListadaDto extends SolicitudArcoRegistradaDto {
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Días hábiles después de hoy hasta vence_en; 0 si venció; null si ya no está abierta' })
  dias_habiles_restantes!: number | null;

  @ApiProperty({ description: 'Abierta y con vence_en antes de hoy' })
  vencida!: boolean;
}

export class SolicitudArcoDetalleDto extends SolicitudArcoListadaDto {
  @ApiProperty()
  descripcion!: string;

  @ApiProperty({ type: TitularArcoDto })
  titular!: TitularArcoDto;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'La persona de PER con ese documento, si existía al registrar' })
  persona_titular_id!: string | null;

  @ApiProperty({ format: 'uuid', description: 'Se descarga por /v1/arc con plat.arco.atender; ARC audita la descarga' })
  documento_archivo_id!: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  registrada_por!: string | null;

  @ApiProperty({ type: [AlertaArcoDto] })
  alertas!: AlertaArcoDto[];

  @ApiProperty()
  version!: number;
}

export class ListadoSolicitudesArcoDto {
  @ApiProperty({ type: [SolicitudArcoListadaDto] })
  items!: SolicitudArcoListadaDto[];

  @ApiProperty()
  total!: number;
}

export function solicitudArcoRegistradaDto(solicitud: SolicitudArco): SolicitudArcoRegistradaDto {
  const datos = solicitud.datos;
  return {
    id: solicitud.id,
    numero: datos.numero,
    derecho: datos.derecho,
    canal: datos.canal,
    estado: datos.estado,
    recibida_en: datos.recibidaEn,
    plazo_dias_habiles: datos.plazo.diasHabiles,
    vence_en: datos.plazo.venceEn,
    alerta_50_en: datos.plazo.alerta50En,
    alerta_80_en: datos.plazo.alerta80En,
    creado_en: datos.creadoEn.toISOString(),
  };
}

function solicitudArcoListadaDto({ solicitud, diasHabilesRestantes, vencida }: SolicitudArcoConPlazo): SolicitudArcoListadaDto {
  return { ...solicitudArcoRegistradaDto(solicitud), dias_habiles_restantes: diasHabilesRestantes, vencida };
}

export function solicitudArcoDetalleDto(conPlazo: SolicitudArcoConPlazo): SolicitudArcoDetalleDto {
  const { solicitud } = conPlazo;
  const datos = solicitud.datos;
  return {
    ...solicitudArcoListadaDto(conPlazo),
    descripcion: datos.descripcion,
    titular: {
      tipo_documento: datos.titular.tipoDocumento,
      numero_documento: datos.titular.numeroDocumento,
      nombre: datos.titular.nombre,
      correo: datos.titular.correo,
    },
    persona_titular_id: datos.personaTitularId,
    documento_archivo_id: datos.documentoArchivoId,
    registrada_por: datos.registradaPor,
    alertas: datos.alertas.map((alerta) => ({ umbral: alerta.umbral, emitida_en: alerta.emitidaEn.toISOString() })),
    version: solicitud.version,
  };
}

export function listadoSolicitudesArcoDto(listado: ListadoSolicitudesArcoConPlazo): ListadoSolicitudesArcoDto {
  return { items: listado.items.map(solicitudArcoListadaDto), total: listado.total };
}
