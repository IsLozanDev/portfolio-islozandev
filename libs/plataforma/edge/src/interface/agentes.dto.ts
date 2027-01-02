import { ApiProperty } from '@nestjs/swagger';
import type { CodigoGenerado } from '../application/generar-codigo.js';
import type { VistaAgente } from '../application/listar-agentes.js';
import { ESTADOS_AGENTE, type EstadoAgente } from '../domain/estado-agente.js';

export class ErrorEdgeDto {
  @ApiProperty({ example: 'CODIGO_INVALIDO' })
  codigo!: string;

  @ApiProperty({ example: 'Código inválido o usado', required: false })
  mensaje?: string;
}

export class CodigoActivacionDto {
  @ApiProperty({ example: 'K7M2Q9XP', description: 'Se muestra una sola vez' })
  codigo!: string;

  @ApiProperty({ format: 'date-time' })
  vence_en!: string;
}

export class AgenteDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'CAJA-PC' })
  nombre_equipo!: string;

  @ApiProperty({ example: 'Windows 11 Pro 10.0.26100' })
  sistema_operativo!: string;

  @ApiProperty({ example: '0.1.0' })
  version_agente!: string;

  @ApiProperty({ enum: ESTADOS_AGENTE, description: 'SIN_DATOS: no se pudo consultar la conexión' })
  estado!: EstadoAgente;

  @ApiProperty({ format: 'date-time' })
  enrolado_en!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  ultima_conexion_en!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revocado_en!: string | null;
}

export function codigoActivacionDto({ codigo, venceEn }: CodigoGenerado): CodigoActivacionDto {
  return { codigo, vence_en: venceEn.toISOString() };
}

export function agenteDto(agente: VistaAgente): AgenteDto {
  return {
    id: agente.id,
    nombre_equipo: agente.nombreEquipo,
    sistema_operativo: agente.sistemaOperativo,
    version_agente: agente.versionAgente,
    estado: agente.estado,
    enrolado_en: agente.enroladoEn.toISOString(),
    ultima_conexion_en: agente.ultimaConexionEn?.toISOString() ?? null,
    revocado_en: agente.revocadoEn?.toISOString() ?? null,
  };
}
