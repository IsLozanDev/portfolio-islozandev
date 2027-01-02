import { ApiProperty } from '@nestjs/swagger';
import { LONGITUDES_AGENTE_EDGE, type LlavePublicaEdge, type RespuestaEnrolamiento, type SolicitudEnrolamiento } from '@vitrina/shared/contracts';
import type { AgenteEnroladoVista } from '../application/enrolar-agente.js';

export class LlavePublicaDto implements LlavePublicaEdge {
  @ApiProperty({ enum: ['EC'] })
  kty!: 'EC';

  @ApiProperty({ enum: ['P-256'] })
  crv!: 'P-256';

  @ApiProperty({ description: 'base64url' })
  x!: string;

  @ApiProperty({ description: 'base64url' })
  y!: string;
}

export class SolicitudEnrolamientoDto implements SolicitudEnrolamiento {
  @ApiProperty({ example: 'K7M2-Q9XP', description: 'Acepta minúsculas, espacios y guiones' })
  codigo!: string;

  @ApiProperty({ example: 'CAJA-PC', maxLength: LONGITUDES_AGENTE_EDGE.nombreEquipo })
  nombre_equipo!: string;

  @ApiProperty({ example: 'Windows 11 Pro 10.0.26100', maxLength: LONGITUDES_AGENTE_EDGE.sistemaOperativo })
  sistema_operativo!: string;

  @ApiProperty({ example: '0.1.0', maxLength: LONGITUDES_AGENTE_EDGE.versionAgente })
  version_agente!: string;

  @ApiProperty({ type: LlavePublicaDto, description: 'JWK sin la parte privada' })
  llave_publica!: LlavePublicaDto;
}

export class RespuestaEnrolamientoDto implements RespuestaEnrolamiento {
  @ApiProperty({ format: 'uuid' })
  agente_id!: string;

  @ApiProperty({ example: 'Huancayo' })
  sucursal_nombre!: string;

  @ApiProperty({ format: 'date-time' })
  hora_servidor!: string;
}

export function respuestaEnrolamientoDto({ agenteId, sucursalNombre, horaServidor }: AgenteEnroladoVista): RespuestaEnrolamientoDto {
  return { agente_id: agenteId, sucursal_nombre: sucursalNombre, hora_servidor: horaServidor.toISOString() };
}
