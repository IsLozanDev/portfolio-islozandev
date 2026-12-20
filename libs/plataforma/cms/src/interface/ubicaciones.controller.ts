import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { BuscarUbicacion } from '../application/buscar-ubicacion.js';
import { PERMISOS_CMS } from '../domain/permisos-cms.js';
import { CmsFiltro } from './cms.filtro.js';
import { ErrorCmsDto } from './sitio-publico.dto.js';
import { BuscarUbicacionDto, ResultadoBusquedaUbicacionDto, resultadoBusquedaUbicacionDto } from './ubicaciones.dto.js';
import { validar } from './validacion.js';

// El largo lo valida el caso de uso: da 400 DIRECCION_INVALIDA, no SOLICITUD_INVALIDA.
const EsquemaBusqueda = z.object({ direccion: z.string() });

/** Ubicar en el mapa la dirección del bloque «Mapa» (84h). POST para que la dirección no quede en la URL ni en los registros de acceso. */
@ApiTags('cms')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (plat.pagina.editar)' })
@UseFilters(CmsFiltro)
@Controller('cms/ubicaciones')
export class UbicacionesController {
  constructor(private readonly buscarUbicacion: BuscarUbicacion) {}

  @Post('busquedas')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiBody({ type: BuscarUbicacionDto })
  @ApiOkResponse({ type: ResultadoBusquedaUbicacionDto, description: 'Lugares de Nominatim en el país de plat.cms.geocodificacion_pais, con caché' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA o DIRECCION_INVALIDA (de 5 a 200 caracteres)' })
  @ApiTooManyRequestsResponse({ type: ErrorCmsDto, description: 'BUSQUEDA_LIMITADA: 10 por minuto por usuario, o el turno del proveedor siguió ocupado 3 s' })
  @ApiServiceUnavailableResponse({ type: ErrorCmsDto, description: 'GEOCODIFICACION_NO_DISPONIBLE: el proveedor falló o tardó, falta el contacto o no hay Redis' })
  async buscar(@Body() cuerpo: unknown): Promise<ResultadoBusquedaUbicacionDto> {
    const { direccion } = validar(EsquemaBusqueda, cuerpo);
    return resultadoBusquedaUbicacionDto(await this.buscarUbicacion.ejecutar(direccion));
  }
}
