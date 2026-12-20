import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { ConsultarPaginas } from '../application/consultar-paginas.js';
import { CrearPagina } from '../application/crear-pagina.js';
import { DescartarBorrador } from '../application/descartar-borrador.js';
import { EliminarPagina } from '../application/eliminar-pagina.js';
import { GuardarBorrador } from '../application/guardar-borrador.js';
import { ListarSitiosDePaginas } from '../application/listar-sitios-de-paginas.js';
import { DespublicarPagina, MarcarPortada, PublicarPagina } from '../application/publicacion-paginas.js';
import { PERMISOS_CMS } from '../domain/permisos-cms.js';
import { CmsFiltro } from './cms.filtro.js';
import {
  CrearPaginaDto,
  DetallePaginaDto,
  detallePaginaDto,
  ErrorBloqueDto,
  GuardarBorradorDto,
  ResumenPaginaDto,
  resumenPaginaDto,
  SitioDePaginasDto,
  sitioDePaginasDto,
  VersionLeidaDto,
} from './paginas.dto.js';
import { ErrorCmsDto } from './sitio-publico.dto.js';
import { validar } from './validacion.js';

const LONGITUD_MINIMA_TITULO = 3;
const LONGITUD_MAXIMA_TITULO = 120;

const EsquemaId = z.object({ id: z.uuid() });
const versionLeida = z.number().int().nonnegative();
// El slug y los bloques se validan en el dominio: dan 422 SLUG_INVALIDO o BLOQUE_INVALIDO con el detalle, no 400.
const EsquemaCrearPagina = z.object({ titulo: z.string().trim().min(LONGITUD_MINIMA_TITULO).max(LONGITUD_MAXIMA_TITULO), slug: z.string() });
const EsquemaBorrador = EsquemaCrearPagina.extend({ bloques: z.unknown(), version: versionLeida });
const EsquemaVersion = z.object({ version: versionLeida });

const DESCRIPCION_SITIO_404 = 'SITIO_NO_ENCONTRADO: no existe, es de otro tenant o está inactivo';
const DESCRIPCION_PAGINA_404 = 'PAGINA_NO_ENCONTRADA: no existe o es de otro tenant';
const DESCRIPCION_CONFLICTO = 'CONFLICTO_VERSION';

/** Páginas del sitio público, sus borradores y su publicación (spec 84, TR-RF-120), en el tenant del token. */
@ApiTags('cms')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (plat.pagina.consultar o plat.pagina.editar)' })
@UseFilters(CmsFiltro)
@Controller('cms')
export class PaginasController {
  constructor(
    private readonly listarSitiosDePaginas: ListarSitiosDePaginas,
    private readonly consultarPaginas: ConsultarPaginas,
    private readonly crearPagina: CrearPagina,
    private readonly guardarBorrador: GuardarBorrador,
    private readonly descartarBorrador: DescartarBorrador,
    private readonly publicarPagina: PublicarPagina,
    private readonly despublicarPagina: DespublicarPagina,
    private readonly marcarPortada: MarcarPortada,
    private readonly eliminarPagina: EliminarPagina,
  ) {}

  @Get('sitios-de-paginas')
  @Permiso(PERMISOS_CMS.consultarPaginas)
  @ApiOkResponse({ type: [SitioDePaginasDto], description: 'Sitios activos del tenant, con host y marca para la vista previa' })
  async sitios(): Promise<SitioDePaginasDto[]> {
    return (await this.listarSitiosDePaginas.ejecutar()).map(sitioDePaginasDto);
  }

  @Get('sitios/:id/paginas')
  @Permiso(PERMISOS_CMS.consultarPaginas)
  @ApiOkResponse({ type: [ResumenPaginaDto], description: 'Sin paginar (máximo 200): la portada primero y después por slug' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  async listar(@Param() parametros: unknown): Promise<ResumenPaginaDto[]> {
    const { id } = validar(EsquemaId, parametros);
    return (await this.consultarPaginas.listar(id)).map(resumenPaginaDto);
  }

  @Post('sitios/:id/paginas')
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiBody({ type: CrearPaginaDto })
  @ApiCreatedResponse({ type: DetallePaginaDto, description: 'En BORRADOR, versión 1 sin bloques; la primera del sitio nace portada' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'SLUG_EN_USO' })
  @ApiUnprocessableEntityResponse({ type: ErrorCmsDto, description: 'SLUG_INVALIDO o LIMITE_PAGINAS (200 por sitio)' })
  async crear(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    const { titulo, slug } = validar(EsquemaCrearPagina, cuerpo);
    return detallePaginaDto(await this.crearPagina.ejecutar(id, { titulo, slug }));
  }

  @Get('paginas/:id')
  @Permiso(PERMISOS_CMS.consultarPaginas)
  @ApiOkResponse({ type: DetallePaginaDto, description: 'Borrador, publicada e imágenes con URL firmadas de 300 s' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  async obtener(@Param() parametros: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    return detallePaginaDto(await this.consultarPaginas.obtener(id));
  }

  @Put('paginas/:id/borrador')
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiBody({ type: GuardarBorradorDto })
  @ApiOkResponse({ type: DetallePaginaDto, description: 'Sobre una página publicada abre un borrador nuevo' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: `${DESCRIPCION_CONFLICTO} o SLUG_EN_USO` })
  @ApiUnprocessableEntityResponse({
    type: ErrorBloqueDto,
    description: 'SLUG_INVALIDO, SLUG_FIJO (ya se publicó), PAGINA_DEMASIADO_GRANDE o BLOQUE_INVALIDO con indice y campo',
  })
  async guardar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    const { titulo, slug, bloques, version } = validar(EsquemaBorrador, cuerpo);
    return detallePaginaDto(await this.guardarBorrador.ejecutar(id, { titulo, slug, bloques, version }));
  }

  @Delete('paginas/:id/borrador')
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiOkResponse({ type: DetallePaginaDto, description: 'Queda la versión publicada' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'SIN_BORRADOR o PAGINA_NO_PUBLICADA (se elimina la página)' })
  async descartar(@Param() parametros: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    return detallePaginaDto(await this.descartarBorrador.ejecutar(id));
  }

  @Post('paginas/:id/publicar')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiBody({ type: VersionLeidaDto })
  @ApiOkResponse({ type: DetallePaginaDto, description: 'Publicada y sin borrador: responde igual, sin evento' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: `${DESCRIPCION_CONFLICTO} o SIN_BORRADOR` })
  @ApiUnprocessableEntityResponse({ type: ErrorCmsDto, description: 'PAGINA_SIN_BLOQUES' })
  async publicar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    const { version } = validar(EsquemaVersion, cuerpo);
    return detallePaginaDto(await this.publicarPagina.ejecutar(id, version));
  }

  @Post('paginas/:id/despublicar')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiBody({ type: VersionLeidaDto })
  @ApiOkResponse({ type: DetallePaginaDto, description: 'Repetido responde igual, sin evento' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: `${DESCRIPCION_CONFLICTO}, PAGINA_NO_PUBLICADA o PAGINA_ES_PORTADA` })
  async despublicar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    const { version } = validar(EsquemaVersion, cuerpo);
    return detallePaginaDto(await this.despublicarPagina.ejecutar(id, version));
  }

  @Post('paginas/:id/portada')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiBody({ type: VersionLeidaDto })
  @ApiOkResponse({ type: DetallePaginaDto, description: 'Le quita la marca a la portada anterior en la misma transacción' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: `${DESCRIPCION_CONFLICTO} o PAGINA_NO_PUBLICADA` })
  async portada(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<DetallePaginaDto> {
    const { id } = validar(EsquemaId, parametros);
    const { version } = validar(EsquemaVersion, cuerpo);
    return detallePaginaDto(await this.marcarPortada.ejecutar(id, version));
  }

  @Delete('paginas/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permiso(PERMISOS_CMS.editarPaginas)
  @ApiNoContentResponse({ description: 'Borra la página y sus versiones' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_PAGINA_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'PAGINA_YA_PUBLICADA o PAGINA_ES_PORTADA' })
  async eliminar(@Param() parametros: unknown): Promise<void> {
    const { id } = validar(EsquemaId, parametros);
    await this.eliminarPagina.ejecutar(id);
  }
}
