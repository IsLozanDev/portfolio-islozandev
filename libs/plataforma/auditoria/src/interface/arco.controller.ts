import { Body, Controller, Get, Inject, Param, Post, Query, UseFilters } from '@nestjs/common';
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
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Clock } from '@vitrina/plataforma/kernel';
import { CLOCK } from '@vitrina/plataforma/kernel-infra';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { ConsultarSolicitudArco } from '../application/arco/consultar-solicitud-arco.js';
import { ListarSolicitudesArco } from '../application/arco/listar-solicitudes-arco.js';
import { RegistrarSolicitudArco } from '../application/arco/registrar-solicitud-arco.js';
import { DERECHOS_ARCO, ESTADOS_ARCO } from '../domain/arco/derechos-arco.js';
import { fechaEnPeru } from '../domain/arco/numero-arco.js';
import { PERMISOS_AUD } from '../domain/permisos-aud.js';
import {
  EsquemaIdSolicitudArco,
  EsquemaListarSolicitudesArco,
  EsquemaRegistrarSolicitudArco,
  ListadoSolicitudesArcoDto,
  listadoSolicitudesArcoDto,
  pedidoArcoDesde,
  RegistrarSolicitudArcoDto,
  SolicitudArcoDetalleDto,
  solicitudArcoDetalleDto,
  SolicitudArcoRegistradaDto,
  solicitudArcoRegistradaDto,
} from './arco.http.js';
import { validar } from './auditoria.http.js';
import { IncidentesFiltro } from './incidentes.http.js';

/**
 * Solicitudes de derechos ARCO del tenant (spec 64, TR-RF-088, TR-RN-029). En R2 las registra el responsable de datos
 * con el pedido que el titular presentó en persona o por correo. Los dos permisos son sensibles: exigen aal2.
 */
@ApiTags('aud')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA (plat.arco.registrar y plat.arco.atender son sensibles)' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO o SUCURSAL_NO_ASIGNADA' })
@ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA' })
@UseFilters(IncidentesFiltro)
@Controller('aud/arco')
export class ArcoController {
  constructor(
    @Inject(RegistrarSolicitudArco) private readonly registrarSolicitud: RegistrarSolicitudArco,
    @Inject(ListarSolicitudesArco) private readonly listarSolicitudes: ListarSolicitudesArco,
    @Inject(ConsultarSolicitudArco) private readonly consultarSolicitud: ConsultarSolicitudArco,
    @Inject(CLOCK) private readonly reloj: Clock,
  ) {}

  @Post()
  @Permiso(PERMISOS_AUD.registrarArco)
  @ApiBody({ type: RegistrarSolicitudArcoDto })
  @ApiCreatedResponse({
    type: SolicitudArcoRegistradaDto,
    description: 'Queda REGISTRADA con número ARCO-AAAA-NNNNN y publica arco.solicitado. El mismo id con el mismo pedido devuelve la existente',
  })
  @ApiConflictResponse({ description: 'SOLICITUD_ARCO_DISTINTA: ese id ya se registró con otros datos' })
  @ApiUnprocessableEntityResponse({ description: 'DOCUMENTO_IDENTIDAD_INVALIDO, RECEPCION_FUTURA, CORREO_TITULAR_REQUERIDO o ARCO_INVALIDO' })
  async registrar(@Body() cuerpo: unknown): Promise<SolicitudArcoRegistradaDto> {
    const datos = validar(EsquemaRegistrarSolicitudArco, cuerpo);
    const recibidaEn = datos.recibida_en ?? fechaEnPeru(this.reloj.now());
    return solicitudArcoRegistradaDto(await this.registrarSolicitud.ejecutar(pedidoArcoDesde(datos, recibidaEn)));
  }

  @Get()
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiQuery({ name: 'estado', required: false, enum: ESTADOS_ARCO })
  @ApiQuery({ name: 'derecho', required: false, enum: DERECHOS_ARCO })
  @ApiQuery({ name: 'vencidas', required: false, enum: ['true', 'false'], description: 'true: abiertas con el plazo pasado; false: las demás' })
  @ApiQuery({ name: 'pagina', required: false, example: 1 })
  @ApiQuery({ name: 'tamano', required: false, example: 20, description: 'Máximo 100' })
  @ApiOkResponse({ type: ListadoSolicitudesArcoDto, description: 'De la más reciente a la más antigua, con los días hábiles restantes' })
  async listar(@Query() consulta: unknown): Promise<ListadoSolicitudesArcoDto> {
    return listadoSolicitudesArcoDto(await this.listarSolicitudes.ejecutar(validar(EsquemaListarSolicitudesArco, consulta)));
  }

  @Get(':id')
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SolicitudArcoDetalleDto, description: 'Con titular, documento y alertas emitidas' })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  async consultar(@Param() parametros: unknown): Promise<SolicitudArcoDetalleDto> {
    const { id } = validar(EsquemaIdSolicitudArco, parametros);
    return solicitudArcoDetalleDto(await this.consultarSolicitud.ejecutar(id));
  }
}
