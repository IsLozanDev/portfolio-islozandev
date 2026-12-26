import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, Query, UseFilters } from '@nestjs/common';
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
import { Permiso, RequiereMfa } from '@vitrina/plataforma/seguridad';
import type { SolicitudEnVersion } from '../application/arco/atender-solicitud-arco.js';
import { ConsultarCumplimientoArco } from '../application/arco/consultar-cumplimiento-arco.js';
import { ConsultarSolicitudArco } from '../application/arco/consultar-solicitud-arco.js';
import { DecidirSolicitudArco } from '../application/arco/decidir-solicitud-arco.js';
import { EjecutarCancelacionArco } from '../application/arco/ejecutar-cancelacion-arco.js';
import { IniciarAtencionArco } from '../application/arco/iniciar-atencion-arco.js';
import { ListarSolicitudesArco } from '../application/arco/listar-solicitudes-arco.js';
import { MarcarEjecucionArco } from '../application/arco/marcar-ejecucion-arco.js';
import { ProrrogarSolicitudArco } from '../application/arco/prorrogar-solicitud-arco.js';
import { RegistrarSolicitudArco } from '../application/arco/registrar-solicitud-arco.js';
import { ResponderSolicitudArco } from '../application/arco/responder-solicitud-arco.js';
import { DERECHOS_ARCO, ESTADOS_ARCO } from '../domain/arco/derechos-arco.js';
import { fechaEnPeru } from '../domain/arco/numero-arco.js';
import { anioEnPeru } from '../domain/incidente/codigo-incidente.js';
import { PERMISOS_AUD } from '../domain/permisos-aud.js';
import {
  CancelacionArcoPedidoDto,
  CumplimientoArcoDto,
  cumplimientoArcoDto,
  DecidirArcoDto,
  EsquemaCancelacionArco,
  EsquemaCumplimientoArco,
  EsquemaDecidirArco,
  EsquemaIdSolicitudArco,
  EsquemaListarSolicitudesArco,
  EsquemaPasoArco,
  EsquemaProrrogarArco,
  EsquemaRegistrarSolicitudArco,
  ListadoSolicitudesArcoDto,
  listadoSolicitudesArcoDto,
  PasoArcoDto,
  pedidoArcoDesde,
  ProrrogarArcoDto,
  RegistrarSolicitudArcoDto,
  SolicitudArcoDetalleDto,
  solicitudArcoDetalleDto,
  SolicitudArcoRegistradaDto,
  solicitudArcoRegistradaDto,
} from './arco.http.js';
import { validar } from './auditoria.http.js';
import { IncidentesFiltro } from './incidentes.http.js';

const DESCRIPCION_409_VERSION = 'CONFLICTO_VERSION: otro proceso cambió la solicitud; vuelva a cargarla';

/**
 * Solicitudes de derechos ARCO del tenant (specs 64 y 65, TR-RF-088, TR-RF-089, TR-RN-029). En R2 las registra y atiende
 * el responsable de datos con el pedido que el titular presentó en persona o por correo. Los dos permisos son
 * sensibles: exigen aal2. Los pasos de la atención piden la `version` del detalle y devuelven el detalle actualizado.
 */
@ApiTags('aud')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA (plat.arco.registrar, plat.arco.atender y plat.arco.cancelar son sensibles)' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO o SUCURSAL_NO_ASIGNADA' })
@ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA' })
@UseFilters(IncidentesFiltro)
@Controller('aud/arco')
export class ArcoController {
  constructor(
    @Inject(RegistrarSolicitudArco) private readonly registrarSolicitud: RegistrarSolicitudArco,
    @Inject(ListarSolicitudesArco) private readonly listarSolicitudes: ListarSolicitudesArco,
    @Inject(ConsultarSolicitudArco) private readonly consultarSolicitud: ConsultarSolicitudArco,
    @Inject(ConsultarCumplimientoArco) private readonly consultarCumplimiento: ConsultarCumplimientoArco,
    @Inject(IniciarAtencionArco) private readonly iniciarAtencionArco: IniciarAtencionArco,
    @Inject(DecidirSolicitudArco) private readonly decidirSolicitud: DecidirSolicitudArco,
    @Inject(MarcarEjecucionArco) private readonly marcarEjecucion: MarcarEjecucionArco,
    @Inject(EjecutarCancelacionArco) private readonly ejecutarCancelacionArco: EjecutarCancelacionArco,
    @Inject(ProrrogarSolicitudArco) private readonly prorrogarSolicitud: ProrrogarSolicitudArco,
    @Inject(ResponderSolicitudArco) private readonly responderSolicitud: ResponderSolicitudArco,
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
  @ApiQuery({ name: 'abiertas', required: false, enum: ['true', 'false'], description: 'true: REGISTRADA, EN_ATENCION y EN_EJECUCION, por vencimiento; false: las demás' })
  @ApiQuery({ name: 'pagina', required: false, example: 1 })
  @ApiQuery({ name: 'tamano', required: false, example: 20, description: 'Máximo 100' })
  @ApiOkResponse({ type: ListadoSolicitudesArcoDto, description: 'De la más reciente a la más antigua (con abiertas=true, por vencimiento), con titular y días hábiles restantes' })
  async listar(@Query() consulta: unknown): Promise<ListadoSolicitudesArcoDto> {
    return listadoSolicitudesArcoDto(await this.listarSolicitudes.ejecutar(validar(EsquemaListarSolicitudesArco, consulta)));
  }

  // Antes de `:id`: Nest resuelve las rutas en orden de declaración.
  @Get('cumplimiento')
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiQuery({ name: 'anio', required: false, example: 2026, description: 'Año de recepción; por defecto, el actual en hora de Perú' })
  @ApiOkResponse({ type: CumplimientoArcoDto, description: 'TR-RNF-116: por mes de recepción, en plazo, fuera de plazo, en curso y porcentaje' })
  async cumplimiento(@Query() consulta: unknown): Promise<CumplimientoArcoDto> {
    const anio = validar(EsquemaCumplimientoArco, consulta).anio ?? anioEnPeru(this.reloj.now());
    return cumplimientoArcoDto(anio, await this.consultarCumplimiento.ejecutar(anio));
  }

  @Get(':id')
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SolicitudArcoDetalleDto, description: 'Con titular, documento, alertas emitidas, lo que dejó la atención y los aportes' })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  async consultar(@Param() parametros: unknown): Promise<SolicitudArcoDetalleDto> {
    return this.detalle(validar(EsquemaIdSolicitudArco, parametros).id);
  }

  @Post(':id/atencion')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: PasoArcoDto })
  @ApiOkResponse({
    type: SolicitudArcoDetalleDto,
    description: 'REGISTRADA → EN_ATENCION y recolecta los aportes. Repetirlo reintenta los aportes en PENDIENTE o ERROR',
  })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  @ApiConflictResponse({ description: `TRANSICION_ARCO_INVALIDA. ${DESCRIPCION_409_VERSION}` })
  async iniciarAtencion(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SolicitudArcoDetalleDto> {
    const pedido = pedidoDePaso(parametros, validar(EsquemaPasoArco, cuerpo));
    await this.iniciarAtencionArco.ejecutar(pedido);
    return this.detalle(pedido.id);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DecidirArcoDto })
  @ApiOkResponse({
    type: SolicitudArcoDetalleDto,
    description:
      'IMPROCEDENTE cierra la solicitud y le escribe el fundamento al titular. PROCEDE o PROCEDE_PARCIAL: el ACCESO sigue EN_ATENCION; los demás derechos pasan a EN_EJECUCION',
  })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  @ApiConflictResponse({ description: `TRANSICION_ARCO_INVALIDA. ${DESCRIPCION_409_VERSION}` })
  @ApiUnprocessableEntityResponse({ description: 'FUNDAMENTO_INVALIDO o CONFIRMACION_REQUERIDA' })
  async decidir(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SolicitudArcoDetalleDto> {
    const { version, ...decision } = validar(EsquemaDecidirArco, cuerpo);
    const pedido = pedidoDePaso(parametros, { version });
    await this.decidirSolicitud.ejecutar({ ...pedido, ...decision });
    return this.detalle(pedido.id);
  }

  @Post(':id/ejecucion')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: PasoArcoDto })
  @ApiOkResponse({ type: SolicitudArcoDetalleDto, description: 'Marca que el cambio aprobado ya se hizo en los sistemas. Una CANCELACION se ejecuta por /cancelacion' })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  @ApiConflictResponse({ description: `TRANSICION_ARCO_INVALIDA (también en una CANCELACION). ${DESCRIPCION_409_VERSION}` })
  async ejecutar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SolicitudArcoDetalleDto> {
    const pedido = pedidoDePaso(parametros, validar(EsquemaPasoArco, cuerpo));
    await this.marcarEjecucion.ejecutar(pedido);
    return this.detalle(pedido.id);
  }

  @Post(':id/cancelacion')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.cancelarArco)
  @RequiereMfa()
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CancelacionArcoPedidoDto })
  @ApiOkResponse({
    type: SolicitudArcoDetalleDto,
    description:
      'TR-RF-090: PER y NOT anonimizan y FE informa su bloqueo legal, cada uno en su punto de retorno. Sin ejecutores en ERROR la solicitud queda ejecutada; repetirlo reintenta solo los que quedaron en ERROR. La primera vez publica persona.cancelacion_aprobada',
  })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  @ApiConflictResponse({ description: `TRANSICION_ARCO_INVALIDA: no es una CANCELACION procedente en ejecución o ya se ejecutó. ${DESCRIPCION_409_VERSION}` })
  @ApiUnprocessableEntityResponse({ description: 'CANCELACION_NO_CONFIRMADA' })
  async ejecutarCancelacion(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SolicitudArcoDetalleDto> {
    const { version, confirmado } = validar(EsquemaCancelacionArco, cuerpo);
    const pedido = pedidoDePaso(parametros, { version });
    await this.ejecutarCancelacionArco.ejecutar({ ...pedido, confirmado });
    return this.detalle(pedido.id);
  }

  @Post(':id/prorroga')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ProrrogarArcoDto })
  @ApiOkResponse({ type: SolicitudArcoDetalleDto, description: 'Suma otra vez el plazo original en días hábiles desde el vencimiento; las alertas vuelven a salir' })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  @ApiConflictResponse({ description: `TRANSICION_ARCO_INVALIDA, PRORROGA_YA_USADA o SOLICITUD_ARCO_VENCIDA. ${DESCRIPCION_409_VERSION}` })
  @ApiUnprocessableEntityResponse({ description: 'JUSTIFICACION_PRORROGA_INVALIDA' })
  async prorrogar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SolicitudArcoDetalleDto> {
    const { version, justificacion } = validar(EsquemaProrrogarArco, cuerpo);
    const pedido = pedidoDePaso(parametros, { version });
    await this.prorrogarSolicitud.ejecutar({ ...pedido, justificacion });
    return this.detalle(pedido.id);
  }

  @Post(':id/respuesta')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.atenderArco)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: PasoArcoDto })
  @ApiOkResponse({
    type: SolicitudArcoDetalleDto,
    description: 'Queda RESPONDIDA y publica arco.respondida. En un ACCESO genera el compilado JSON, lo guarda en ARC y lo adjunta al correo del titular',
  })
  @ApiNotFoundResponse({ description: 'SOLICITUD_ARCO_NO_ENCONTRADA' })
  @ApiConflictResponse({
    description: `TRANSICION_ARCO_INVALIDA, EJECUCION_PENDIENTE, APORTES_PENDIENTES o APORTES_CON_ERROR. ${DESCRIPCION_409_VERSION}`,
  })
  async responder(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<SolicitudArcoDetalleDto> {
    const pedido = pedidoDePaso(parametros, validar(EsquemaPasoArco, cuerpo));
    await this.responderSolicitud.ejecutar(pedido);
    return this.detalle(pedido.id);
  }

  private async detalle(id: string): Promise<SolicitudArcoDetalleDto> {
    return solicitudArcoDetalleDto(await this.consultarSolicitud.ejecutar(id));
  }
}

function pedidoDePaso(parametros: unknown, { version }: { version: number }): SolicitudEnVersion {
  return { id: validar(EsquemaIdSolicitudArco, parametros).id, version };
}
