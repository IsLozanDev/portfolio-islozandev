import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConflictError, DomainError, ForbiddenError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';
import { z } from 'zod';
import { AuditoriaNoDisponibleError } from '../domain/errores.js';
import {
  ESTADOS_INCIDENTE,
  LONGITUD_MAXIMA_DESCRIPCION,
  LONGITUD_MAXIMA_JUSTIFICACION,
  LONGITUD_MAXIMA_MEDIDAS,
  LONGITUD_MAXIMA_MOTIVO_DESCARTE,
  ORIGENES_INCIDENTE,
  UMBRALES_ALERTA_HORAS,
} from '../domain/incidente/estados-incidente.js';
import type { Incidente } from '../domain/incidente/incidente.js';
import type { TenantDelIncidente } from '../application/incidentes/consultar-incidente.js';
import type { ListadoIncidentes } from '../application/ports/repositorio-incidentes.port.js';

interface Respuesta {
  status(codigo: number): { json(cuerpo: unknown): unknown };
}

// Los específicos van antes que su clase base: gana el primero que coincide.
const ESTADOS_HTTP: ReadonlyArray<readonly [abstract new (...argumentos: never[]) => DomainError, number]> = [
  [AuditoriaNoDisponibleError, HttpStatus.SERVICE_UNAVAILABLE],
  [ValidationError, HttpStatus.UNPROCESSABLE_ENTITY],
  [ConflictError, HttpStatus.CONFLICT],
  [NotFoundError, HttpStatus.NOT_FOUND],
  [ForbiddenError, HttpStatus.FORBIDDEN],
];

/** Errores de dominio de /v1/aud/incidentes como `{ codigo, mensaje }`. Las reglas del plazo responden 422. */
@Catch(DomainError)
export class IncidentesFiltro implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const estado = ESTADOS_HTTP.find(([tipo]) => error instanceof tipo)?.[1] ?? HttpStatus.INTERNAL_SERVER_ERROR;
    host.switchToHttp().getResponse<Respuesta>().status(estado).json({ codigo: error.code, mensaje: error.message });
  }
}

const TAMANO_PAGINA_DEFECTO = 20;
const TAMANO_PAGINA_MAXIMO = 100;
const LONGITUD_MAXIMA_CATEGORIA = 60;
const MAXIMO_CATEGORIAS = 30;
const MAXIMO_TENANTS_AFECTADOS = 500;
const DECIMAS_POR_HORA = 10;

const instante = z.iso.datetime({ offset: true }).transform((texto) => new Date(texto));
const categorias = z.array(z.string().trim().min(1).max(LONGITUD_MAXIMA_CATEGORIA)).max(MAXIMO_CATEGORIAS);
const titulares = z.number().int().min(0).nullable();
const medidas = z.string().max(LONGITUD_MAXIMA_MEDIDAS).nullable();

export const EsquemaListarIncidentes = z.object({
  estado: z.enum(ESTADOS_INCIDENTE).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(TAMANO_PAGINA_MAXIMO).default(TAMANO_PAGINA_DEFECTO),
});

export const EsquemaIdIncidente = z.object({ id: z.uuid() });

export const EsquemaRegistrarIncidente = z.object({
  fecha_conocimiento: instante,
  descripcion: z.string().max(LONGITUD_MAXIMA_DESCRIPCION),
  tenants_afectados: z.array(z.uuid()).min(1).max(MAXIMO_TENANTS_AFECTADOS),
  categorias_datos: categorias.default([]),
  titulares_estimados: titulares.default(null),
  medidas: medidas.default(null),
});

export const EsquemaConfirmarIncidente = z.object({
  fecha_conocimiento: instante,
  descripcion: z.string().max(LONGITUD_MAXIMA_DESCRIPCION).optional(),
  categorias_datos: categorias.optional(),
  titulares_estimados: titulares.optional(),
  medidas: medidas.optional(),
});

export const EsquemaDescartarIncidente = z.object({ motivo: z.string().max(LONGITUD_MAXIMA_MOTIVO_DESCARTE) });

export const EsquemaMedidasIncidente = z.object({ categorias_datos: categorias, titulares_estimados: titulares, medidas });

export const EsquemaNotificacionAnpd = z.object({
  notificado_en: instante,
  justificacion: z.string().max(LONGITUD_MAXIMA_JUSTIFICACION).nullable().default(null),
});

export class RegistrarIncidenteDto {
  @ApiProperty({ format: 'date-time', description: 'Cuándo se conoció el incidente; no futura. Desde aquí corren las 48 h' })
  fecha_conocimiento!: string;

  @ApiProperty({ maxLength: LONGITUD_MAXIMA_DESCRIPCION })
  descripcion!: string;

  @ApiProperty({ type: [String], format: 'uuid', description: 'Al menos uno; deben existir en ORG' })
  tenants_afectados!: string[];

  @ApiPropertyOptional({ type: [String], example: ['IDENTIFICACION', 'CONTACTO'] })
  categorias_datos?: string[];

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0 })
  titulares_estimados?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: LONGITUD_MAXIMA_MEDIDAS })
  medidas?: string | null;
}

export class ConfirmarIncidenteDto {
  @ApiProperty({ format: 'date-time', description: 'No futura; vence_en = fecha_conocimiento + 48 h' })
  fecha_conocimiento!: string;

  @ApiPropertyOptional({ maxLength: LONGITUD_MAXIMA_DESCRIPCION, description: 'Reemplaza la del borrador' })
  descripcion?: string;

  @ApiPropertyOptional({ type: [String] })
  categorias_datos?: string[];

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0 })
  titulares_estimados?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  medidas?: string | null;
}

export class DescartarIncidenteDto {
  @ApiProperty({ maxLength: LONGITUD_MAXIMA_MOTIVO_DESCARTE, description: 'Por qué la rotura no afectó datos personales' })
  motivo!: string;
}

export class MedidasIncidenteDto {
  @ApiProperty({ type: [String] })
  categorias_datos!: string[];

  @ApiProperty({ type: Number, nullable: true, minimum: 0 })
  titulares_estimados!: number | null;

  @ApiProperty({ type: String, nullable: true, maxLength: LONGITUD_MAXIMA_MEDIDAS })
  medidas!: string | null;
}

export class NotificacionAnpdDto {
  @ApiProperty({ format: 'date-time', description: 'Cuándo se presentó a la ANPD; no anterior a la fecha de conocimiento ni futura' })
  notificado_en!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Obligatoria si notificado_en pasa de vence_en' })
  justificacion?: string | null;
}

export class AlertaIncidenteDto {
  @ApiProperty({ enum: UMBRALES_ALERTA_HORAS })
  umbral_horas!: number;

  @ApiProperty({ format: 'date-time' })
  emitida_en!: string;
}

export class TenantAfectadoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'null si el tenant ya no existe' })
  razon_social!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  ruc!: string | null;
}

export class IncidenteListadoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'INC-2026-0001' })
  codigo!: string;

  @ApiProperty({ enum: ESTADOS_INCIDENTE })
  estado!: string;

  @ApiProperty({ enum: ORIGENES_INCIDENTE })
  origen!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'null en BORRADOR' })
  fecha_conocimiento!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  vence_en!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Horas hasta vence_en (negativas si venció); null si el plazo no corre' })
  horas_restantes!: number | null;

  @ApiProperty()
  tenants_afectados!: number;

  @ApiProperty({ format: 'date-time' })
  creado_en!: string;
}

export class IncidenteDetalleDto extends IncidenteListadoDto {
  @ApiProperty()
  descripcion!: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  tenants_afectados_ids!: string[];

  @ApiPropertyOptional({ type: [TenantAfectadoDto], description: 'Solo en GET /:id; las acciones no lo traen' })
  tenants?: TenantAfectadoDto[];

  @ApiProperty({ type: [String] })
  categorias_datos!: string[];

  @ApiPropertyOptional({ type: Number, nullable: true })
  titulares_estimados!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  medidas!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  notificado_anpd_en!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  justificacion_tardia!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  motivo_descarte!: string | null;

  @ApiProperty({ type: [AlertaIncidenteDto] })
  alertas!: AlertaIncidenteDto[];

  @ApiProperty()
  version!: number;
}

export class ListadoIncidentesDto {
  @ApiProperty({ type: [IncidenteListadoDto] })
  items!: IncidenteListadoDto[];

  @ApiProperty()
  total!: number;
}

const iso = (instanteOpcional: Date | null): string | null => instanteOpcional?.toISOString() ?? null;

/** Redondeadas a una décima: la consola muestra el reloj, no necesita más. */
function horasRestantes(incidente: Incidente, ahora: Date): number | null {
  const horas = incidente.horasRestantes(ahora);
  return horas === null ? null : Math.round(horas * DECIMAS_POR_HORA) / DECIMAS_POR_HORA;
}

export function incidenteListadoDto(incidente: Incidente, ahora: Date): IncidenteListadoDto {
  const datos = incidente.datos;
  return {
    id: incidente.id,
    codigo: datos.codigo,
    estado: datos.estado,
    origen: datos.origen,
    fecha_conocimiento: iso(datos.fechaConocimiento),
    vence_en: iso(incidente.venceEn),
    horas_restantes: horasRestantes(incidente, ahora),
    tenants_afectados: datos.tenantsAfectados.length,
    creado_en: datos.creadoEn.toISOString(),
  };
}

export function incidenteDetalleDto(incidente: Incidente, ahora: Date): IncidenteDetalleDto {
  const datos = incidente.datos;
  return {
    ...incidenteListadoDto(incidente, ahora),
    descripcion: datos.descripcion,
    tenants_afectados_ids: [...datos.tenantsAfectados],
    categorias_datos: [...datos.categoriasDatos],
    titulares_estimados: datos.titularesEstimados,
    medidas: datos.medidas,
    notificado_anpd_en: iso(datos.notificadoAnpdEn),
    justificacion_tardia: datos.justificacionTardia,
    motivo_descarte: datos.motivoDescarte,
    alertas: datos.alertas.map((alerta) => ({ umbral_horas: alerta.umbralHoras, emitida_en: alerta.emitidaEn.toISOString() })),
    version: incidente.version,
  };
}

export function incidenteConsultadoDto(incidente: Incidente, tenants: readonly TenantDelIncidente[], ahora: Date): IncidenteDetalleDto {
  return {
    ...incidenteDetalleDto(incidente, ahora),
    tenants: tenants.map((tenant) => ({ id: tenant.id, razon_social: tenant.razonSocial, ruc: tenant.ruc })),
  };
}

export function listadoIncidentesDto(listado: ListadoIncidentes, ahora: Date): ListadoIncidentesDto {
  return { items: listado.items.map((incidente) => incidenteListadoDto(incidente, ahora)), total: listado.total };
}

export function nombreArchivoInforme(codigo: string): string {
  return `informe-anpd-${codigo}.xlsx`;
}

