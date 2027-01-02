import { Body, Controller, Post, UseFilters, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { LimiteTasaGuard, Publico } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { EnrolarAgente } from '../application/enrolar-agente.js';
import { ErrorEdgeDto } from './agentes.dto.js';
import { EdgeFiltro } from './edge.filtro.js';
import { RespuestaEnrolamientoDto, respuestaEnrolamientoDto, SolicitudEnrolamientoDto } from './enrolamientos.dto.js';
import { EsquemaNombreEquipo, EsquemaSistemaOperativo, EsquemaVersionAgente } from './textos-agente.js';
import { validar } from './validacion.js';

const LONGITUD_MAXIMA_CODIGO = 20;

const EsquemaEnrolamiento = z.object({
  codigo: z.string().min(1).max(LONGITUD_MAXIMA_CODIGO),
  nombre_equipo: EsquemaNombreEquipo,
  sistema_operativo: EsquemaSistemaOperativo,
  version_agente: EsquemaVersionAgente,
  // Entera: el dominio responde LLAVE_INVALIDA si trae la parte privada u otra curva.
  llave_publica: z.record(z.string(), z.unknown()),
});

/** Canje del código (spec 132). El equipo todavía no tiene credencial: ruta pública con límite por minuto (TR-RNF-015). */
@ApiTags('edge')
@UseGuards(LimiteTasaGuard)
@UseFilters(EdgeFiltro)
@Controller('edge/enrolamientos')
export class EnrolamientosController {
  constructor(private readonly enrolarAgente: EnrolarAgente) {}

  @Post()
  @Publico()
  @ApiOperation({ summary: 'Canjea un código por un agente; repetirlo con la misma llave devuelve el mismo agente' })
  @ApiBody({ type: SolicitudEnrolamientoDto })
  @ApiCreatedResponse({ type: RespuestaEnrolamientoDto })
  @ApiBadRequestResponse({ type: ErrorEdgeDto, description: 'SOLICITUD_INVALIDA' })
  @ApiUnprocessableEntityResponse({ type: ErrorEdgeDto, description: 'CODIGO_INVALIDO o LLAVE_INVALIDA' })
  @ApiTooManyRequestsResponse({ type: ErrorEdgeDto, description: 'DEMASIADAS_SOLICITUDES con Retry-After' })
  async enrolar(@Body() cuerpo: unknown): Promise<RespuestaEnrolamientoDto> {
    const solicitud = validar(EsquemaEnrolamiento, cuerpo);
    return respuestaEnrolamientoDto(
      await this.enrolarAgente.ejecutar({
        codigo: solicitud.codigo,
        nombreEquipo: solicitud.nombre_equipo,
        sistemaOperativo: solicitud.sistema_operativo,
        versionAgente: solicitud.version_agente,
        llavePublica: solicitud.llave_publica,
      }),
    );
  }
}
