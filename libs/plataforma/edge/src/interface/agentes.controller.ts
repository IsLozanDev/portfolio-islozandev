import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { GenerarCodigo } from '../application/generar-codigo.js';
import { ListarAgentes } from '../application/listar-agentes.js';
import { RevocarAgente } from '../application/revocar-agente.js';
import { PERMISOS_EDGE } from '../domain/permisos-edge.js';
import { AgenteDto, agenteDto, CodigoActivacionDto, codigoActivacionDto, ErrorEdgeDto } from './agentes.dto.js';
import { EdgeFiltro } from './edge.filtro.js';
import { validar } from './validacion.js';

const EsquemaAgente = z.object({ id: z.uuid() });

/** Agentes locales de la sucursal activa (spec 132, TR-RF-134). */
@ApiTags('edge')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true, description: 'La sucursal cuyos agentes se administran' })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA (permiso sensible)' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (plat.edge.enrolar)' })
@UseFilters(EdgeFiltro)
@Controller('edge')
export class AgentesController {
  constructor(
    private readonly generarCodigo: GenerarCodigo,
    private readonly listarAgentes: ListarAgentes,
    private readonly revocarAgente: RevocarAgente,
  ) {}

  @Post('codigos-activacion')
  @Permiso(PERMISOS_EDGE.enrolar)
  @ApiOperation({ summary: 'Código de un solo uso para enrolar un equipo; anula el anterior sin usar' })
  @ApiCreatedResponse({ type: CodigoActivacionDto })
  @ApiUnprocessableEntityResponse({ type: ErrorEdgeDto, description: 'SUCURSAL_INACTIVA' })
  async generar(): Promise<CodigoActivacionDto> {
    return codigoActivacionDto(await this.generarCodigo.ejecutar());
  }

  @Get('agentes')
  @Permiso(PERMISOS_EDGE.enrolar)
  @ApiOperation({ summary: 'Agentes de la sucursal activa, los revocados al final' })
  @ApiOkResponse({ type: [AgenteDto] })
  async listar(): Promise<AgenteDto[]> {
    return (await this.listarAgentes.ejecutar()).map(agenteDto);
  }

  @Post('agentes/:id/revocar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permiso(PERMISOS_EDGE.enrolar)
  @ApiOperation({ summary: 'Revoca el agente y corta su conexión; repetirlo no cambia nada' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ type: ErrorEdgeDto, description: 'SOLICITUD_INVALIDA: el id no es un uuid' })
  @ApiNotFoundResponse({ type: ErrorEdgeDto, description: 'AGENTE_NO_ENCONTRADO: no existe o es de otra sucursal' })
  async revocar(@Param() parametros: unknown): Promise<void> {
    await this.revocarAgente.ejecutar(validar(EsquemaAgente, parametros).id);
  }
}
