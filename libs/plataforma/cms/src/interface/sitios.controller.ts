import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Query, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { CambiarMarca } from '../application/cambiar-marca.js';
import { CambiarMarco } from '../application/cambiar-marco.js';
import { ConsultarDisponibilidad } from '../application/consultar-disponibilidad.js';
import { ConsultarPaginasEnlazables } from '../application/consultar-paginas-enlazables.js';
import { ConsultarSitios, ListarProductosConSitio } from '../application/consultar-sitios.js';
import { CrearSitio } from '../application/crear-sitio.js';
import { RegistrarDominioPropio, RetirarDominio, VerificarDominio } from '../application/dominios-propios.js';
import { PERMISOS_CMS } from '../domain/permisos-cms.js';
import { CmsFiltro } from './cms.filtro.js';
import { CambiarMarcoDto, PaginaEnlazableDto, paginaEnlazableDto } from './marco.dto.js';
import { ErrorCmsDto } from './sitio-publico.dto.js';
import {
  advertenciaDto,
  CambiarMarcaDto,
  CrearSitioDto,
  DisponibilidadDto,
  disponibilidadDto,
  DominioDto,
  dominioDto,
  MarcaCambiadaDto,
  ProductoConSitioDto,
  productoConSitioDto,
  RegistrarDominioDto,
  SitioDto,
  sitioDto,
} from './sitios.dto.js';
import { validar } from './validacion.js';

const LONGITUD_MAXIMA_HOST = 253;
const LONGITUD_MAXIMA_SUBDOMINIO = 40;
const LONGITUD_MAXIMA_PRODUCTO = 10;
const LONGITUD_COLOR = 7;
const LONGITUD_MAXIMA_TIPOGRAFIA = 30;

const EsquemaSitio = z.object({ id: z.uuid() });
const EsquemaDominioDelSitio = z.object({ id: z.uuid(), dominioId: z.uuid() });
const EsquemaDisponibilidad = z.object({ subdominio: z.string().min(1).max(LONGITUD_MAXIMA_SUBDOMINIO) });
const EsquemaCrearSitio = z.object({
  producto_codigo: z.string().min(1).max(LONGITUD_MAXIMA_PRODUCTO),
  subdominio: z.string().min(1).max(LONGITUD_MAXIMA_SUBDOMINIO),
});
const EsquemaMarca = z.object({
  logo_archivo_id: z.uuid().nullable(),
  favicon_archivo_id: z.uuid().nullable(),
  color_primario: z.string().length(LONGITUD_COLOR),
  color_secundario: z.string().length(LONGITUD_COLOR),
  tipografia: z.string().min(1).max(LONGITUD_MAXIMA_TIPOGRAFIA),
  version: z.number().int().nonnegative(),
});
const EsquemaDominio = z.object({ host: z.string().min(1).max(LONGITUD_MAXIMA_HOST) });
// Solo la versión: el marco lo valida el dominio para responder 422 MARCO_INVALIDO con el campo, no 400.
const EsquemaMarco = z.looseObject({ version: z.number().int().nonnegative() });

const DESCRIPCION_SITIO_404 = 'SITIO_NO_ENCONTRADO: no existe o es de otro tenant';
const DESCRIPCION_DOMINIO_404 = `${DESCRIPCION_SITIO_404}; DOMINIO_NO_ENCONTRADO: no es de ese sitio`;

/** El sitio público del tenant por producto, sus dominios, su marca y su marco (specs 83 y 84d, TR-RF-119), en el tenant del token. */
@ApiTags('cms')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (plat.sitio.consultar o plat.sitio.configurar)' })
@UseFilters(CmsFiltro)
@Controller('cms')
export class SitiosController {
  constructor(
    private readonly consultarSitios: ConsultarSitios,
    private readonly consultarDisponibilidad: ConsultarDisponibilidad,
    private readonly listarProductosConSitio: ListarProductosConSitio,
    private readonly crearSitio: CrearSitio,
    private readonly cambiarMarca: CambiarMarca,
    private readonly cambiarMarco: CambiarMarco,
    private readonly consultarPaginasEnlazables: ConsultarPaginasEnlazables,
    private readonly registrarDominio: RegistrarDominioPropio,
    private readonly verificarDominio: VerificarDominio,
    private readonly retirarDominio: RetirarDominio,
  ) {}

  @Get('sitios')
  @Permiso(PERMISOS_CMS.consultar)
  @ApiOkResponse({ type: [SitioDto], description: 'Uno por producto, con sus dominios vigentes y la marca' })
  async listar(): Promise<SitioDto[]> {
    return (await this.consultarSitios.listar()).map(sitioDto);
  }

  @Get('sitios/disponibilidad')
  @Permiso(PERMISOS_CMS.consultar)
  @ApiQuery({ name: 'subdominio', required: true, example: 'donlucho' })
  @ApiOkResponse({ type: DisponibilidadDto, description: 'Mira los sitios de toda la plataforma' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  async disponibilidad(@Query() consulta: unknown): Promise<DisponibilidadDto> {
    const { subdominio } = validar(EsquemaDisponibilidad, consulta);
    return disponibilidadDto(await this.consultarDisponibilidad.ejecutar(subdominio));
  }

  @Get('sitios/:id')
  @Permiso(PERMISOS_CMS.consultar)
  @ApiOkResponse({ type: SitioDto })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  async obtener(@Param() parametros: unknown): Promise<SitioDto> {
    const { id } = validar(EsquemaSitio, parametros);
    return sitioDto(await this.consultarSitios.obtener(id));
  }

  @Get('productos-con-sitio')
  @Permiso(PERMISOS_CMS.consultar)
  @ApiOkResponse({ type: [ProductoConSitioDto], description: 'Con suscripción vigente y dominio base, todavía sin sitio' })
  async productosConSitio(): Promise<ProductoConSitioDto[]> {
    return (await this.listarProductosConSitio.ejecutar()).map(productoConSitioDto);
  }

  @Post('sitios')
  @Permiso(PERMISOS_CMS.configurar)
  @ApiBody({ type: CrearSitioDto })
  @ApiCreatedResponse({ type: SitioDto, description: 'Con su subdominio ACTIVO y la marca por defecto' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'SUBDOMINIO_NO_DISPONIBLE o SITIO_YA_EXISTE' })
  @ApiUnprocessableEntityResponse({ type: ErrorCmsDto, description: 'SUBDOMINIO_INVALIDO o PRODUCTO_SIN_SITIO' })
  async crear(@Body() cuerpo: unknown): Promise<SitioDto> {
    const { producto_codigo, subdominio } = validar(EsquemaCrearSitio, cuerpo);
    return sitioDto(await this.crearSitio.ejecutar({ productoCodigo: producto_codigo, subdominio }));
  }

  @Put('sitios/:id/marca')
  @Permiso(PERMISOS_CMS.configurar)
  @ApiBody({ type: CambiarMarcaDto })
  @ApiOkResponse({ type: MarcaCambiadaDto, description: 'Un primario sin contraste AA se guarda con CONTRASTE_INSUFICIENTE' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'CONFLICTO_VERSION' })
  @ApiUnprocessableEntityResponse({ type: ErrorCmsDto, description: 'MARCA_INVALIDA: color, tipografía o archivo que no se puede usar' })
  async marca(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<MarcaCambiadaDto> {
    const { id } = validar(EsquemaSitio, parametros);
    const marca = validar(EsquemaMarca, cuerpo);
    const { sitio, advertencias } = await this.cambiarMarca.ejecutar(id, {
      logoArchivoId: marca.logo_archivo_id,
      faviconArchivoId: marca.favicon_archivo_id,
      colorPrimario: marca.color_primario,
      colorSecundario: marca.color_secundario,
      tipografia: marca.tipografia,
      version: marca.version,
    });
    return { sitio: sitioDto(sitio), advertencias: advertencias.map(advertenciaDto) };
  }

  @Put('sitios/:id/marco')
  @Permiso(PERMISOS_CMS.configurar)
  @ApiBody({ type: CambiarMarcoDto })
  @ApiOkResponse({ type: SitioDto, description: 'Reemplaza la cabecera y el pie completos y se aplica de inmediato' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA: falta la versión' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'CONFLICTO_VERSION' })
  @ApiUnprocessableEntityResponse({
    type: ErrorCmsDto,
    description: 'MARCO_INVALIDO con `campo`: formato o límite, o una página que no es del sitio o un ancla que no tiene',
  })
  async marco(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SitioDto> {
    const { id } = validar(EsquemaSitio, parametros);
    const { version, ...marco } = validar(EsquemaMarco, cuerpo);
    return sitioDto(await this.cambiarMarco.ejecutar(id, { marco, version }));
  }

  @Get('sitios/:id/paginas-enlazables')
  @Permiso(PERMISOS_CMS.consultar)
  @ApiOkResponse({ type: [PaginaEnlazableDto], description: 'Las páginas del sitio con sus anclas, para los selectores de «Cabecera y pie»' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  async paginasEnlazables(@Param() parametros: unknown): Promise<PaginaEnlazableDto[]> {
    const { id } = validar(EsquemaSitio, parametros);
    return (await this.consultarPaginasEnlazables.ejecutar(id)).map(paginaEnlazableDto);
  }

  @Post('sitios/:id/dominios')
  @Permiso(PERMISOS_CMS.configurar)
  @ApiBody({ type: RegistrarDominioDto })
  @ApiCreatedResponse({ type: DominioDto, description: 'PENDIENTE_DNS con los registros a crear' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_SITIO_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'DOMINIO_EN_USO o DOMINIO_PROPIO_EXISTENTE' })
  @ApiUnprocessableEntityResponse({ type: ErrorCmsDto, description: 'DOMINIO_INVALIDO: no es un FQDN o cae bajo un dominio de la plataforma' })
  async registrar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<DominioDto> {
    const { id } = validar(EsquemaSitio, parametros);
    const { host } = validar(EsquemaDominio, cuerpo);
    return dominioDto(await this.registrarDominio.ejecutar(id, host));
  }

  @Post('sitios/:id/dominios/:dominioId/verificar')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_CMS.configurar)
  @ApiOkResponse({ type: DominioDto, description: 'Vuelve a PENDIENTE_DNS con el plazo de 72 h reiniciado y verifica en el acto' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_DOMINIO_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'TRANSICION_DOMINIO_INVALIDA: solo PENDIENTE_DNS o ERROR' })
  async verificar(@Param() parametros: unknown): Promise<DominioDto> {
    const { id, dominioId } = validar(EsquemaDominioDelSitio, parametros);
    return dominioDto(await this.verificarDominio.ejecutar(id, dominioId));
  }

  @Post('sitios/:id/dominios/:dominioId/retirar')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_CMS.configurar)
  @ApiOkResponse({ type: DominioDto, description: 'RETIRADO: el host queda libre' })
  @ApiBadRequestResponse({ type: ErrorCmsDto, description: 'SOLICITUD_INVALIDA' })
  @ApiNotFoundResponse({ type: ErrorCmsDto, description: DESCRIPCION_DOMINIO_404 })
  @ApiConflictResponse({ type: ErrorCmsDto, description: 'TRANSICION_DOMINIO_INVALIDA: el subdominio o uno ya retirado' })
  async retirar(@Param() parametros: unknown): Promise<DominioDto> {
    const { id, dominioId } = validar(EsquemaDominioDelSitio, parametros);
    return dominioDto(await this.retirarDominio.ejecutar(id, dominioId));
  }
}
