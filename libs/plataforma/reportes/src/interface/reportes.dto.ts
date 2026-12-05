import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import type { ResultadoReporte, SolicitudEjecucion } from '../application/ejecutar-reporte.js';
import { TIPOS_COLUMNA, TOTALES_COLUMNA, type ColumnaReporte } from '../domain/columna-reporte.js';
import { ALCANCES_REPORTE, FORMATOS_REPORTE, type DefinicionReporte } from '../domain/definicion-reporte.js';
import { TIPOS_FILTRO, type FiltroReporte } from '../domain/filtro-reporte.js';
import { TAMANO_PAGINA_MAXIMO, TAMANO_PAGINA_POR_DEFECTO } from '../domain/limites.js';

// Los valores de cada filtro los valida el dominio contra la definición (422 FILTRO_INVALIDO).
export const EsquemaEjecutarReporte = z.object({
  filtros: z.record(z.string(), z.unknown()).default({}),
  pagina: z.number().int().min(1).default(1),
  tamano: z.number().int().min(1).max(TAMANO_PAGINA_MAXIMO).default(TAMANO_PAGINA_POR_DEFECTO),
});

/** 400 con las rutas de los campos inválidos; nunca los valores. */
export function solicitudDe(cuerpo: unknown): SolicitudEjecucion {
  const resultado = EsquemaEjecutarReporte.safeParse(cuerpo ?? {});
  if (resultado.success) return resultado.data;
  const errores = [...new Set(resultado.error.issues.map((problema) => problema.path.join('.') || '(cuerpo)'))];
  throw new HttpException({ codigo: 'SOLICITUD_INVALIDA', errores }, HttpStatus.BAD_REQUEST);
}

export class FiltroReporteDto {
  @ApiProperty({ example: 'fecha_emision' })
  nombre!: string;

  @ApiProperty({ example: 'Fecha de emisión' })
  etiqueta!: string;

  @ApiProperty({ enum: TIPOS_FILTRO, description: 'FECHA se envía como { desde, hasta } en AAAA-MM-DD, los dos incluidos' })
  tipo!: string;

  @ApiProperty()
  obligatorio!: boolean;

  @ApiPropertyOptional({ type: [String], description: 'Solo en LISTA: los valores admitidos' })
  opciones?: string[];
}

export class ColumnaReporteDto {
  @ApiProperty({ example: 'total' })
  nombre!: string;

  @ApiProperty({ example: 'Total' })
  etiqueta!: string;

  @ApiProperty({ enum: TIPOS_COLUMNA })
  tipo!: string;

  @ApiPropertyOptional({ enum: TOTALES_COLUMNA, description: 'Solo en NUMERO y MONEDA' })
  total?: string;
}

export class ReporteResumenDto {
  @ApiProperty({ example: 'plat.comprobantes_emitidos' })
  codigo!: string;

  @ApiProperty()
  nombre!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  descripcion!: string | null;

  @ApiProperty({ enum: ALCANCES_REPORTE, description: 'SUCURSAL: sin alcance TENANT solo se ve la sucursal de X-Sucursal-Id' })
  alcance!: string;

  @ApiProperty({ enum: FORMATOS_REPORTE, isArray: true, description: 'Formatos de exportación (spec 81)' })
  formatos!: string[];

  @ApiProperty({ description: 'Ejecutarlo deja un registro rep.reporte.ejecutar en la auditoría' })
  datos_personales!: boolean;
}

export class ReporteDetalleDto extends ReporteResumenDto {
  @ApiProperty({ type: [FiltroReporteDto] })
  filtros!: FiltroReporteDto[];

  @ApiProperty({ type: [ColumnaReporteDto] })
  columnas!: ColumnaReporteDto[];
}

export class EjecutarReporteDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { fecha_emision: { desde: '2026-09-01', hasta: '2026-09-30' }, moneda: 'PEN' },
    description: 'Por nombre de filtro. En un reporte SUCURSAL, sucursal_id pide ver otra sucursal (solo con alcance TENANT)',
  })
  filtros?: Record<string, unknown>;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  pagina?: number;

  @ApiPropertyOptional({ default: TAMANO_PAGINA_POR_DEFECTO, minimum: 1, maximum: TAMANO_PAGINA_MAXIMO })
  tamano?: number;
}

export class ResultadoReporteDto {
  @ApiProperty({ type: [ColumnaReporteDto] })
  columnas!: ColumnaReporteDto[];

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description: 'Por nombre de columna. NUMERO y MONEDA como texto decimal exacto; FECHA como AAAA-MM-DD; FECHA_HORA en ISO 8601',
  })
  filas!: Record<string, unknown>[];

  @ApiProperty({ description: 'Filas de todo el filtro' })
  total_filas!: number;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { total_gravado: '101694.92', igv: '18305.08', total: '120000.00' },
    description: 'Suma de cada columna con total sobre todo el filtro, no sobre la página',
  })
  totales!: Record<string, string>;

  @ApiProperty()
  pagina!: number;

  @ApiProperty()
  tamano!: number;
}

export function reporteResumenDto(definicion: DefinicionReporte): ReporteResumenDto {
  return {
    codigo: definicion.codigo,
    nombre: definicion.nombre,
    descripcion: definicion.descripcion,
    alcance: definicion.alcance,
    formatos: definicion.formatos,
    datos_personales: definicion.datosPersonales,
  };
}

export function reporteDetalleDto(definicion: DefinicionReporte): ReporteDetalleDto {
  return { ...reporteResumenDto(definicion), filtros: definicion.filtros.map(filtroDto), columnas: definicion.columnas.map(columnaDto) };
}

export function resultadoReporteDto(resultado: ResultadoReporte): ResultadoReporteDto {
  return {
    columnas: resultado.columnas.map(columnaDto),
    filas: resultado.filas,
    total_filas: resultado.totalFilas,
    totales: resultado.totales,
    pagina: resultado.pagina,
    tamano: resultado.tamano,
  };
}

function filtroDto({ nombre, etiqueta, tipo, obligatorio, opciones }: FiltroReporte): FiltroReporteDto {
  return { nombre, etiqueta, tipo, obligatorio, ...(opciones ? { opciones } : {}) };
}

function columnaDto({ nombre, etiqueta, tipo, total }: ColumnaReporte): ColumnaReporteDto {
  return { nombre, etiqueta, tipo, ...(total ? { total } : {}) };
}
