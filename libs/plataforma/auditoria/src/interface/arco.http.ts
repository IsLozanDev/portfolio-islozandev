import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import type { DetalleSolicitudArco } from '../application/arco/consultar-solicitud-arco.js';
import type { ListadoSolicitudesArcoConPlazo } from '../application/arco/listar-solicitudes-arco.js';
import type { SolicitudArcoConPlazo } from '../application/arco/plazo-restante.js';
import { ESTADOS_APORTE, type AporteArco } from '../domain/arco/aporte-arco.js';
import { RESULTADOS_CANCELACION, type EjecucionCancelacion } from '../domain/arco/cancelacion-arco.js';
import type { CumplimientoMensualArco } from '../domain/arco/cumplimiento-arco.js';
import {
  DECISIONES_ARCO,
  LONGITUD_MAXIMA_FUNDAMENTO,
  LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA,
  LONGITUD_MINIMA_FUNDAMENTO,
  LONGITUD_MINIMA_JUSTIFICACION_PRORROGA,
} from '../domain/arco/decision-arco.js';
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
import type { AtencionArco, PedidoArco, SolicitudArco, TitularArco } from '../domain/arco/solicitud-arco.js';

const TAMANO_PAGINA_DEFECTO = 20;
const TAMANO_PAGINA_MAXIMO = 100;
const BOOLEANOS_DE_CONSULTA = { true: true, false: false } as const;
const VERSION_MINIMA = 1;
/** Los mismos límites que el CHECK de aud.contador_arco.anio. */
const ANIO_MINIMO = 2000;
const ANIO_MAXIMO = 9999;

const booleanoDeConsulta = z
  .enum(['true', 'false'])
  .transform((texto) => BOOLEANOS_DE_CONSULTA[texto])
  .optional();

export const EsquemaListarSolicitudesArco = z.object({
  estado: z.enum(ESTADOS_ARCO).optional(),
  derecho: z.enum(DERECHOS_ARCO).optional(),
  vencidas: booleanoDeConsulta,
  abiertas: booleanoDeConsulta,
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(TAMANO_PAGINA_MAXIMO).default(TAMANO_PAGINA_DEFECTO),
});

export const EsquemaIdSolicitudArco = z.object({ id: z.uuid() });

/** La versión que el responsable tenía a la vista: si otro cambió la solicitud, 409 CONFLICTO_VERSION. */
const versionLeida = z.number().int().min(VERSION_MINIMA);

export const EsquemaPasoArco = z.object({ version: versionLeida });

/** Sin `confirmado` el dominio responde 422 CONFIRMACION_REQUERIDA; el largo mínimo del fundamento también es suyo. */
export const EsquemaDecidirArco = z.object({
  decision: z.enum(DECISIONES_ARCO),
  fundamento: z.string().max(LONGITUD_MAXIMA_FUNDAMENTO),
  confirmado: z.boolean().default(false),
  version: versionLeida,
});

/** Sin `confirmado` en true el dominio responde 422 CANCELACION_NO_CONFIRMADA. */
export const EsquemaCancelacionArco = z.object({
  confirmado: z.boolean().default(false),
  version: versionLeida,
});

export const EsquemaProrrogarArco = z.object({
  justificacion: z.string().max(LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA),
  version: versionLeida,
});

export const EsquemaCumplimientoArco = z.object({ anio: z.coerce.number().int().min(ANIO_MINIMO).max(ANIO_MAXIMO).optional() });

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

/** Lo que la bandeja muestra del titular: sin el correo, que solo va en el detalle. */
export class TitularListadoArcoDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO_TITULAR })
  tipo_documento!: string;

  @ApiProperty({ maxLength: LONGITUD_MAXIMA_DOCUMENTO_TITULAR })
  numero_documento!: string;

  @ApiProperty({ maxLength: LONGITUD_MAXIMA_NOMBRE_TITULAR })
  nombre!: string;
}

export class TitularArcoDto extends TitularListadoArcoDto {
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

/** Lo que comparten la fila de la bandeja y el detalle, sin el titular: cada uno lleva el suyo. */
export class SolicitudArcoConPlazoDto extends SolicitudArcoRegistradaDto {
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Días hábiles después de hoy hasta vence_en; 0 si venció; null si ya no está abierta' })
  dias_habiles_restantes!: number | null;

  @ApiProperty({ description: 'Abierta y con vence_en antes de hoy' })
  vencida!: boolean;

  @ApiProperty()
  prorrogada!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true, description: 'Fecha de la respuesta en hora de Perú' })
  respondida_en!: string | null;
}

export class SolicitudArcoListadaDto extends SolicitudArcoConPlazoDto {
  @ApiProperty({ type: TitularListadoArcoDto })
  titular!: TitularListadoArcoDto;
}

export class PasoArcoDto {
  @ApiProperty({ minimum: VERSION_MINIMA, description: 'La `version` del detalle que se tenía a la vista (bloqueo optimista)' })
  version!: number;
}

export class DecidirArcoDto extends PasoArcoDto {
  @ApiProperty({ enum: DECISIONES_ARCO })
  decision!: string;

  @ApiProperty({ minLength: LONGITUD_MINIMA_FUNDAMENTO, maxLength: LONGITUD_MAXIMA_FUNDAMENTO })
  fundamento!: string;

  @ApiProperty({ description: 'Confirmación explícita del responsable (TR-RNF-021): debe llegar en true' })
  confirmado!: boolean;
}

export class CancelacionArcoPedidoDto extends PasoArcoDto {
  @ApiProperty({ description: 'Confirmación explícita de una acción irreversible (TR-RNF-021): debe llegar en true' })
  confirmado!: boolean;
}

export class ProrrogarArcoDto extends PasoArcoDto {
  @ApiProperty({ minLength: LONGITUD_MINIMA_JUSTIFICACION_PRORROGA, maxLength: LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA })
  justificacion!: string;
}

/** Con los datos aportados solo en el detalle, detrás del mismo permiso sensible y aal2 que el titular y el documento. */
export class AporteArcoDto {
  @ApiProperty({ example: 'PER', description: 'Código del componente o producto que aporta' })
  aportante!: string;

  @ApiProperty({ enum: ESTADOS_APORTE })
  estado!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'null mientras está PENDIENTE o en ERROR' })
  aportado_en!: string | null;

  @ApiProperty()
  intentos!: number;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Lo que el aportante entregó sobre el titular; null salvo en APORTADO',
  })
  datos!: Record<string, unknown> | null;
}

/** Spec 68: lo que un ejecutor de plataforma hizo con los datos del titular, sin los valores borrados. */
export class CancelacionArcoDto {
  @ApiProperty({ example: 'PER', description: 'Componente que ejecutó: PER, NOT o FE' })
  ejecutor!: string;

  @ApiProperty({ enum: RESULTADOS_CANCELACION })
  resultado!: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'number' },
    nullable: true,
    example: { contactos: 2, consentimientos_revocados: 3 },
    description: 'Solo conteos; null en ERROR y SIN_DATOS',
  })
  detalle!: Record<string, number> | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'null mientras está PENDIENTE o en ERROR' })
  ejecutado_en!: string | null;

  @ApiProperty()
  intentos!: number;
}

export class SolicitudArcoDetalleDto extends SolicitudArcoConPlazoDto {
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

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  atencion_iniciada_en!: string | null;

  @ApiPropertyOptional({ type: String, enum: DECISIONES_ARCO, nullable: true })
  decision!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  fundamento!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  decidida_en!: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  decidida_por!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'Cuándo se marcó que el cambio se hizo en los sistemas' })
  ejecutada_en!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  prorroga_justificacion!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  prorrogada_en!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true, description: 'El vencimiento antes de la prórroga' })
  vence_original_en!: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'El compilado de un ACCESO: se descarga por /v1/arc con plat.arco.atender; ARC audita la descarga' })
  compilado_archivo_id!: string | null;

  @ApiProperty({ type: [AporteArcoDto] })
  aportes!: AporteArcoDto[];

  @ApiProperty({ type: [CancelacionArcoDto], description: 'Vacío salvo en una CANCELACION ya ejecutada o intentada' })
  cancelacion!: CancelacionArcoDto[];

  @ApiProperty()
  version!: number;
}

export class CumplimientoMensualArcoDto {
  @ApiProperty({ minimum: 1, maximum: 12, description: 'Mes de recepción' })
  mes!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty({ description: 'Respondidas hasta el último día del plazo' })
  en_plazo!: number;

  @ApiProperty({ description: 'Respondidas después del vencimiento, más las abiertas con el plazo ya pasado' })
  fuera_de_plazo!: number;

  @ApiProperty({ description: 'Abiertas con el plazo todavía corriendo' })
  en_curso!: number;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'En plazo sobre en plazo más fuera de plazo; null si ninguna tiene resultado' })
  porcentaje_en_plazo!: number | null;
}

export class CumplimientoArcoDto {
  @ApiProperty()
  anio!: number;

  @ApiProperty({ type: [CumplimientoMensualArcoDto], description: 'Los doce meses, de enero a diciembre' })
  meses!: CumplimientoMensualArcoDto[];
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

function solicitudArcoConPlazoDto({ solicitud, diasHabilesRestantes, vencida }: SolicitudArcoConPlazo): SolicitudArcoConPlazoDto {
  const { atencion } = solicitud.datos;
  return {
    ...solicitudArcoRegistradaDto(solicitud),
    dias_habiles_restantes: diasHabilesRestantes,
    vencida,
    prorrogada: atencion.prorroga !== null,
    respondida_en: atencion.respondidaEn,
  };
}

function titularListadoArcoDto({ tipoDocumento, numeroDocumento, nombre }: TitularArco): TitularListadoArcoDto {
  return { tipo_documento: tipoDocumento, numero_documento: numeroDocumento, nombre };
}

function solicitudArcoListadaDto(conPlazo: SolicitudArcoConPlazo): SolicitudArcoListadaDto {
  return { ...solicitudArcoConPlazoDto(conPlazo), titular: titularListadoArcoDto(conPlazo.solicitud.datos.titular) };
}

type AtencionArcoDto = Pick<
  SolicitudArcoDetalleDto,
  | 'atencion_iniciada_en'
  | 'decision'
  | 'fundamento'
  | 'decidida_en'
  | 'decidida_por'
  | 'ejecutada_en'
  | 'prorrogada'
  | 'prorroga_justificacion'
  | 'prorrogada_en'
  | 'vence_original_en'
  | 'respondida_en'
  | 'compilado_archivo_id'
>;

const instanteIso = (instante: Date | null | undefined): string | null => instante?.toISOString() ?? null;

function atencionArcoDto({ iniciadaEn, decision, ejecutadaEn, prorroga, respondidaEn, compiladoArchivoId }: AtencionArco): AtencionArcoDto {
  return {
    atencion_iniciada_en: instanteIso(iniciadaEn),
    decision: decision?.decision ?? null,
    fundamento: decision?.fundamento ?? null,
    decidida_en: instanteIso(decision?.decididaEn),
    decidida_por: decision?.decididaPor ?? null,
    ejecutada_en: instanteIso(ejecutadaEn),
    prorrogada: prorroga !== null,
    prorroga_justificacion: prorroga?.justificacion ?? null,
    prorrogada_en: instanteIso(prorroga?.prorrogadaEn),
    vence_original_en: prorroga?.venceOriginalEn ?? null,
    respondida_en: respondidaEn,
    compilado_archivo_id: compiladoArchivoId,
  };
}

function aporteArcoDto({ aportante, estado, aportadoEn, intentos, datos }: AporteArco): AporteArcoDto {
  return { aportante, estado, aportado_en: instanteIso(aportadoEn), intentos, datos };
}

function cancelacionArcoDto({ ejecutor, resultado, detalle, ejecutadoEn, intentos }: EjecucionCancelacion): CancelacionArcoDto {
  return { ejecutor, resultado, detalle, ejecutado_en: instanteIso(ejecutadoEn), intentos };
}

export function solicitudArcoDetalleDto(detalle: DetalleSolicitudArco): SolicitudArcoDetalleDto {
  const { solicitud, aportes, cancelacion, ...plazo } = detalle;
  const datos = solicitud.datos;
  return {
    ...solicitudArcoConPlazoDto({ solicitud, ...plazo }),
    descripcion: datos.descripcion,
    titular: { ...titularListadoArcoDto(datos.titular), correo: datos.titular.correo },
    persona_titular_id: datos.personaTitularId,
    documento_archivo_id: datos.documentoArchivoId,
    registrada_por: datos.registradaPor,
    alertas: datos.alertas.map((alerta) => ({ umbral: alerta.umbral, emitida_en: alerta.emitidaEn.toISOString() })),
    ...atencionArcoDto(datos.atencion),
    aportes: aportes.map(aporteArcoDto),
    cancelacion: cancelacion.map(cancelacionArcoDto),
    version: solicitud.version,
  };
}

export function cumplimientoArcoDto(anio: number, meses: readonly CumplimientoMensualArco[]): CumplimientoArcoDto {
  return {
    anio,
    meses: meses.map((mes) => ({
      mes: mes.mes,
      total: mes.total,
      en_plazo: mes.enPlazo,
      fuera_de_plazo: mes.fueraDePlazo,
      en_curso: mes.enCurso,
      porcentaje_en_plazo: mes.porcentajeEnPlazo,
    })),
  };
}

export function listadoSolicitudesArcoDto(listado: ListadoSolicitudesArcoConPlazo): ListadoSolicitudesArcoDto {
  return { items: listado.items.map(solicitudArcoListadaDto), total: listado.total };
}
