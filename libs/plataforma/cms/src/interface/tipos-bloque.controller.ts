import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiHeader, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { ListarTiposBloque } from '../application/listar-tipos-bloque.js';
import { PERMISOS_CMS } from '../domain/permisos-cms.js';
import { TipoBloqueDto, tipoBloqueDto } from './paginas.dto.js';

/** Los tipos de bloque registrados (estáticos, de plataforma y de productos) para el editor del 84b. */
@ApiTags('cms')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (plat.pagina.consultar)' })
@Controller('cms')
export class TiposBloqueController {
  constructor(private readonly listarTiposBloque: ListarTiposBloque) {}

  @Get('tipos-bloque')
  @Permiso(PERMISOS_CMS.consultarPaginas)
  @ApiOkResponse({ type: [TipoBloqueDto] })
  listar(): TipoBloqueDto[] {
    return this.listarTiposBloque.ejecutar().map(tipoBloqueDto);
  }
}
