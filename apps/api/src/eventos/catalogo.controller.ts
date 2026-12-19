import { Controller, Get, Inject, Param, Query, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiProperty,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ConsultarCatalogoEventos, PERMISOS_EVT } from '@vitrina/plataforma/eventos';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { CatalogoFiltro, detalleDto, EsquemaConsulta, EsquemaTipo, tipoDto, validar, type TipoDeEventoJson, type VersionJson } from './catalogo.http.js';

class VersionDto implements VersionJson {
  @ApiProperty({ example: 2, minimum: 1 })
  schema_version!: number;

  @ApiProperty({ format: 'date-time' })
  registrado_en!: string;
}

class VersionConEsquemaDto extends VersionDto {
  @ApiProperty({ type: Object, description: 'JSON Schema del payload en esta versión' })
  esquema!: object;
}

class TipoDeEventoDto implements TipoDeEventoJson<VersionDto> {
  @ApiProperty({ example: 'cpe.emitido' })
  tipo!: string;

  @ApiProperty({ example: 'PLAT', description: 'Código del producto que lo publica' })
  productor!: string;

  @ApiProperty({ description: 'Visible para integraciones externas. No se cambia desde la API' })
  publico!: boolean;

  @ApiProperty({ type: [VersionDto], description: 'De la más antigua a la vigente' })
  versiones!: VersionDto[];

  @ApiProperty({ type: [String], example: ['fe-envios'], description: 'Consumidores suscritos con @SuscribirEvento' })
  consumidores!: string[];
}

class DetalleTipoDeEventoDto extends TipoDeEventoDto {
  @ApiProperty({ type: [VersionConEsquemaDto], description: 'De la más antigua a la vigente, con su esquema' })
  declare versiones: VersionConEsquemaDto[];
}

/** TR-RF-094. Vive en apps/api: comp:evt no puede importar seguridad (PL-10). Catálogo global, igual para todo tenant. */
@ApiTags('evt')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO o SUCURSAL_NO_ASIGNADA' })
@UseFilters(CatalogoFiltro)
@Controller('evt/catalogo')
export class CatalogoController {
  constructor(@Inject(ConsultarCatalogoEventos) private readonly consultarCatalogo: ConsultarCatalogoEventos) {}

  @Get()
  @Permiso(PERMISOS_EVT.eventoCatalogo)
  @ApiQuery({ name: 'tipo', required: false, example: 'cpe.emitido', description: 'Coincidencia exacta' })
  @ApiQuery({ name: 'productor', required: false, example: 'PLAT', description: 'Coincidencia exacta' })
  @ApiOkResponse({ type: [TipoDeEventoDto], description: 'Tipos de evento registrados, por tipo' })
  @ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA' })
  async listar(@Query() consulta: unknown): Promise<TipoDeEventoDto[]> {
    const tipos = await this.consultarCatalogo.listar(validar(EsquemaConsulta, consulta));
    return tipos.map(tipoDto);
  }

  @Get(':tipo')
  @Permiso(PERMISOS_EVT.eventoCatalogo)
  @ApiParam({ name: 'tipo', example: 'cpe.emitido' })
  @ApiOkResponse({ type: DetalleTipoDeEventoDto })
  @ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ description: 'TIPO_DE_EVENTO_NO_ENCONTRADO' })
  async detalle(@Param('tipo') tipo: string): Promise<DetalleTipoDeEventoDto> {
    return detalleDto(await this.consultarCatalogo.detalle(validar(EsquemaTipo, tipo)));
  }
}
