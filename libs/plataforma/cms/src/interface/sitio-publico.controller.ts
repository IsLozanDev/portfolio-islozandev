import { Controller, Get, Query, UseFilters, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { LimiteTasaGuard, Publico } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { ResolverSitioPorHost } from '../application/resolver-sitio-por-host.js';
import { CmsFiltro } from './cms.filtro.js';
import { ErrorCmsDto, SitioPublicoDto, sitioPublicoDto } from './sitio-publico.dto.js';
import { validar } from './validacion.js';

const LONGITUD_MAXIMA_HOST = 253;
const EsquemaConsulta = z.object({ host: z.string().trim().min(1).max(LONGITUD_MAXIMA_HOST) });

/** Resolución pública de un host a su sitio (spec 83). Sin sesión, con límite de tasa por IP (TR-RNF-015). */
@ApiTags('cms')
@UseGuards(LimiteTasaGuard)
@UseFilters(CmsFiltro)
@ApiTooManyRequestsResponse({ type: ErrorCmsDto, description: 'DEMASIADAS_SOLICITUDES con Retry-After' })
@Controller('cms/publico')
export class SitioPublicoController {
  constructor(private readonly resolverSitio: ResolverSitioPorHost) {}

  @Get('sitio')
  @Publico()
  @ApiOperation({ summary: 'Sitio y marca de un host activo, con URLs firmadas de 300 s' })
  @ApiQuery({ name: 'host', required: true, example: 'donlucho.sazonpos.pe' })
  @ApiOkResponse({ type: SitioPublicoDto })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA: falta el host o es demasiado largo' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: 'SITIO_NO_ENCONTRADO: host desconocido, pendiente, con error o retirado' })
  async sitio(@Query() consulta: unknown): Promise<SitioPublicoDto> {
    const { host } = validar(EsquemaConsulta, consulta);
    return sitioPublicoDto(await this.resolverSitio.ejecutar(host));
  }
}
