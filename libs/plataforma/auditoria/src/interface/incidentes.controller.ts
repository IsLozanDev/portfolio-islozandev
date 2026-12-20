import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Logger, Param, Post, Put, Query, Res, UseFilters } from '@nestjs/common';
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
  ApiProduces,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Clock } from '@vitrina/plataforma/kernel';
import { CLOCK } from '@vitrina/plataforma/kernel-infra';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { CerrarIncidente } from '../application/incidentes/cerrar-incidente.js';
import { ConfirmarIncidente } from '../application/incidentes/confirmar-incidente.js';
import { ConsultarIncidente } from '../application/incidentes/consultar-incidente.js';
import { DescartarIncidente } from '../application/incidentes/descartar-incidente.js';
import { GenerarInformeAnpd } from '../application/incidentes/generar-informe-anpd.js';
import { ListarIncidentes } from '../application/incidentes/listar-incidentes.js';
import { RegistrarIncidente } from '../application/incidentes/registrar-incidente.js';
import { RegistrarMedidas } from '../application/incidentes/registrar-medidas.js';
import { RegistrarNotificacionAnpd } from '../application/incidentes/registrar-notificacion-anpd.js';
import { ESTADOS_INCIDENTE } from '../domain/incidente/estados-incidente.js';
import type { Incidente } from '../domain/incidente/incidente.js';
import { PERMISOS_AUD } from '../domain/permisos-aud.js';
import { validar } from './auditoria.http.js';
import {
  ConfirmarIncidenteDto,
  DescartarIncidenteDto,
  EsquemaConfirmarIncidente,
  EsquemaDescartarIncidente,
  EsquemaIdIncidente,
  EsquemaListarIncidentes,
  EsquemaMedidasIncidente,
  EsquemaNotificacionAnpd,
  EsquemaRegistrarIncidente,
  incidenteConsultadoDto,
  IncidenteDetalleDto,
  incidenteDetalleDto,
  IncidentesFiltro,
  ListadoIncidentesDto,
  listadoIncidentesDto,
  MedidasIncidenteDto,
  nombreArchivoInforme,
  NotificacionAnpdDto,
  RegistrarIncidenteDto,
} from './incidentes.http.js';

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DESCRIPCION_403 = 'SIN_PERMISO, SUCURSAL_NO_ASIGNADA u OPERADOR_REQUERIDO (solo el tenant operador)';
const DESCRIPCION_409 = 'TRANSICION_INCIDENTE_INVALIDA (no corresponde al estado) o CONFLICTO_VERSION';

/** La respuesta de Express como destino del archivo. */
type RespuestaDescarga = NodeJS.WritableStream & {
  setHeader(nombre: string, valor: string): void;
  headersSent: boolean;
  destroy(error?: Error): void;
};

/**
 * Incidentes de seguridad de datos de la plataforma (spec 63, TR-RF-091, TR-RN-048). Solo desde la consola del tenant
 * operador, con `plat.incidente.gestionar` (sensible: exige aal2). Desde la fecha de conocimiento corren 48 h para
 * notificar a la ANPD.
 */
@ApiTags('aud')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA (plat.incidente.gestionar es sensible)' })
@ApiForbiddenResponse({ description: DESCRIPCION_403 })
@ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA' })
@UseFilters(IncidentesFiltro)
@Controller('aud/incidentes')
export class IncidentesController {
  private readonly logger = new Logger('Auditoria');

  constructor(
    @Inject(ListarIncidentes) private readonly listarIncidentes: ListarIncidentes,
    @Inject(ConsultarIncidente) private readonly consultarIncidente: ConsultarIncidente,
    @Inject(RegistrarIncidente) private readonly registrarIncidente: RegistrarIncidente,
    @Inject(ConfirmarIncidente) private readonly confirmarIncidente: ConfirmarIncidente,
    @Inject(DescartarIncidente) private readonly descartarIncidente: DescartarIncidente,
    @Inject(RegistrarMedidas) private readonly registrarMedidas: RegistrarMedidas,
    @Inject(RegistrarNotificacionAnpd) private readonly registrarNotificacion: RegistrarNotificacionAnpd,
    @Inject(CerrarIncidente) private readonly cerrarIncidente: CerrarIncidente,
    @Inject(GenerarInformeAnpd) private readonly generarInforme: GenerarInformeAnpd,
    @Inject(CLOCK) private readonly reloj: Clock,
  ) {}

  @Get()
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiQuery({ name: 'estado', required: false, enum: ESTADOS_INCIDENTE })
  @ApiQuery({ name: 'pagina', required: false, example: 1 })
  @ApiQuery({ name: 'tamano', required: false, example: 20, description: 'Máximo 100' })
  @ApiOkResponse({ type: ListadoIncidentesDto, description: 'Del más reciente al más antiguo, con vence_en y horas restantes' })
  async listar(@Query() consulta: unknown): Promise<ListadoIncidentesDto> {
    const filtro = validar(EsquemaListarIncidentes, consulta);
    return listadoIncidentesDto(await this.listarIncidentes.ejecutar(filtro), this.reloj.now());
  }

  @Get(':id')
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: IncidenteDetalleDto, description: 'Con tenants afectados (razón social y RUC) y alertas emitidas' })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  async consultar(@Param() parametros: unknown): Promise<IncidenteDetalleDto> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    const { incidente, tenants } = await this.consultarIncidente.ejecutar(id);
    return incidenteConsultadoDto(incidente, tenants, this.reloj.now());
  }

  @Post()
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiBody({ type: RegistrarIncidenteDto })
  @ApiCreatedResponse({ type: IncidenteDetalleDto, description: 'Queda ABIERTO con código INC-AAAA-NNNN; publica aud.incidente.registrado' })
  @ApiUnprocessableEntityResponse({ description: 'FECHA_CONOCIMIENTO_FUTURA, TENANT_AFECTADO_INEXISTENTE o INCIDENTE_INVALIDO' })
  async registrar(@Body() cuerpo: unknown): Promise<IncidenteDetalleDto> {
    const datos = validar(EsquemaRegistrarIncidente, cuerpo);
    const incidente = await this.registrarIncidente.ejecutar({
      fechaConocimiento: datos.fecha_conocimiento,
      descripcion: datos.descripcion,
      tenantsAfectados: datos.tenants_afectados,
      categoriasDatos: datos.categorias_datos,
      titularesEstimados: datos.titulares_estimados,
      medidas: datos.medidas,
    });
    return this.detalle(incidente);
  }

  @Post(':id/confirmacion')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConfirmarIncidenteDto })
  @ApiOkResponse({ type: IncidenteDetalleDto, description: 'BORRADOR → ABIERTO; el plazo corre desde fecha_conocimiento' })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  @ApiConflictResponse({ description: DESCRIPCION_409 })
  @ApiUnprocessableEntityResponse({ description: 'FECHA_CONOCIMIENTO_FUTURA o INCIDENTE_INVALIDO' })
  async confirmar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<IncidenteDetalleDto> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    const datos = validar(EsquemaConfirmarIncidente, cuerpo);
    const incidente = await this.confirmarIncidente.ejecutar(id, {
      fechaConocimiento: datos.fecha_conocimiento,
      descripcion: datos.descripcion,
      categoriasDatos: datos.categorias_datos,
      titularesEstimados: datos.titulares_estimados,
      medidas: datos.medidas,
    });
    return this.detalle(incidente);
  }

  @Post(':id/descarte')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DescartarIncidenteDto })
  @ApiOkResponse({ type: IncidenteDetalleDto, description: 'BORRADOR → DESCARTADO; nunca corre plazo ni sale alerta' })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  @ApiConflictResponse({ description: DESCRIPCION_409 })
  @ApiUnprocessableEntityResponse({ description: 'INCIDENTE_INVALIDO (motivo vacío)' })
  async descartar(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<IncidenteDetalleDto> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    const { motivo } = validar(EsquemaDescartarIncidente, cuerpo);
    return this.detalle(await this.descartarIncidente.ejecutar(id, motivo));
  }

  @Put(':id/medidas')
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: MedidasIncidenteDto })
  @ApiOkResponse({ type: IncidenteDetalleDto })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  @ApiConflictResponse({ description: DESCRIPCION_409 })
  @ApiUnprocessableEntityResponse({ description: 'INCIDENTE_INVALIDO' })
  async medidas(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<IncidenteDetalleDto> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    const datos = validar(EsquemaMedidasIncidente, cuerpo);
    const incidente = await this.registrarMedidas.ejecutar(id, {
      categoriasDatos: datos.categorias_datos,
      titularesEstimados: datos.titulares_estimados,
      medidas: datos.medidas,
    });
    return this.detalle(incidente);
  }

  @Post(':id/notificacion-anpd')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: NotificacionAnpdDto })
  @ApiOkResponse({ type: IncidenteDetalleDto, description: 'NOTIFICADO, o NOTIFICADO_FUERA_DE_PLAZO si pasó de vence_en' })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  @ApiConflictResponse({ description: DESCRIPCION_409 })
  @ApiUnprocessableEntityResponse({ description: 'JUSTIFICACION_TARDIA_REQUERIDA, NOTIFICACION_ANTERIOR_AL_CONOCIMIENTO o NOTIFICACION_FUTURA' })
  async notificarAnpd(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<IncidenteDetalleDto> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    const { notificado_en, justificacion } = validar(EsquemaNotificacionAnpd, cuerpo);
    return this.detalle(await this.registrarNotificacion.ejecutar(id, { notificadoEn: notificado_en, justificacion }));
  }

  @Post(':id/cierre')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: IncidenteDetalleDto, description: 'NOTIFICADO o NOTIFICADO_FUERA_DE_PLAZO → CERRADO' })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  @ApiConflictResponse({ description: DESCRIPCION_409 })
  async cerrar(@Param() parametros: unknown): Promise<IncidenteDetalleDto> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    return this.detalle(await this.cerrarIncidente.ejecutar(id));
  }

  @Get(':id/informe')
  @Permiso(PERMISOS_AUD.gestionarIncidentes)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiProduces(TIPO_XLSX)
  @ApiOkResponse({ description: 'Informe XLSX para la ANPD. Queda una fila aud.incidente.descargar_informe en la auditoría' })
  @ApiNotFoundResponse({ description: 'INCIDENTE_NO_ENCONTRADO' })
  @ApiServiceUnavailableResponse({ description: 'AUDITORIA_NO_DISPONIBLE: no se pudo auditar la descarga; no se envía archivo' })
  async informe(@Param() parametros: unknown, @Res() respuesta: RespuestaDescarga): Promise<void> {
    const { id } = validar(EsquemaIdIncidente, parametros);
    try {
      await this.generarInforme.ejecutar(id, (incidente) => this.conCabeceras(respuesta, incidente));
    } catch (error) {
      if (!respuesta.headersSent) throw error;
      this.logger.error({ evento: 'aud.incidente.informe.error', incidente_id: id, error: error instanceof Error ? error.name : typeof error });
      respuesta.destroy();
    }
  }

  /** Las cabeceras de descarga van recién al escribir: antes, un 4xx o 503 sale como JSON. */
  private conCabeceras(respuesta: RespuestaDescarga, incidente: Incidente): NodeJS.WritableStream {
    respuesta.setHeader('Content-Type', TIPO_XLSX);
    respuesta.setHeader('Content-Disposition', `attachment; filename="${nombreArchivoInforme(incidente.datos.codigo)}"`);
    return respuesta;
  }

  private detalle(incidente: Incidente): IncidenteDetalleDto {
    return incidenteDetalleDto(incidente, this.reloj.now());
  }
}
