import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { ConsultarReporte } from '../application/consultar-reporte.js';
import { EjecutarReporte } from '../application/ejecutar-reporte.js';
import { ListarReportes } from '../application/listar-reportes.js';
import { MAXIMO_FILAS_SINCRONO } from '../domain/limites.js';
import { PERMISOS_REP } from '../domain/permisos-rep.js';
import {
  EjecutarReporteDto,
  ReporteDetalleDto,
  reporteDetalleDto,
  ReporteResumenDto,
  reporteResumenDto,
  ResultadoReporteDto,
  resultadoReporteDto,
  solicitudDe,
} from './reportes.dto.js';
import { ReportesFiltro } from './reportes.filtro.js';

const DESCRIPCION_404 = 'REPORTE_NO_ENCONTRADO: no existe, está inactivo o falta el permiso del reporte';

/** Reportes declarados en los manifiestos (spec 80, TR-RF-096 y TR-RF-097 síncrono), en el tenant del token. */
@ApiTags('rep')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (plat.reporte.ejecutar) o SUCURSAL_NO_ASIGNADA' })
@UseFilters(ReportesFiltro)
@Controller('rep/reportes')
export class ReportesController {
  constructor(
    @Inject(ListarReportes) private readonly listarReportes: ListarReportes,
    @Inject(ConsultarReporte) private readonly consultarReporte: ConsultarReporte,
    @Inject(EjecutarReporte) private readonly ejecutarReporte: EjecutarReporte,
  ) {}

  @Get()
  @Permiso(PERMISOS_REP.ejecutar)
  @ApiOkResponse({ type: [ReporteResumenDto], description: 'Los activos cuyo permiso tiene el actor, por código' })
  async listar(): Promise<ReporteResumenDto[]> {
    return (await this.listarReportes.ejecutar()).map(reporteResumenDto);
  }

  @Get(':codigo')
  @Permiso(PERMISOS_REP.ejecutar)
  @ApiOkResponse({ type: ReporteDetalleDto })
  @ApiNotFoundResponse({ description: DESCRIPCION_404 })
  async consultar(@Param('codigo') codigo: string): Promise<ReporteDetalleDto> {
    return reporteDetalleDto(await this.consultarReporte.ejecutar(codigo));
  }

  @Post(':codigo/ejecutar')
  @HttpCode(HttpStatus.OK)
  @Permiso(PERMISOS_REP.ejecutar)
  @ApiBody({ type: EjecutarReporteDto })
  @ApiOkResponse({ type: ResultadoReporteDto, description: 'Una página en el orden declarado, con los totales de todo el filtro' })
  @ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA: pagina o tamano fuera de rango, o filtros que no son un objeto' })
  @ApiForbiddenResponse({
    description: 'SUCURSAL_FUERA_DE_ALCANCE (sucursal_id de otra sucursal sin alcance TENANT) o ALCANCE_TENANT_REQUERIDO (reporte TENANT)',
  })
  @ApiNotFoundResponse({ description: DESCRIPCION_404 })
  @ApiUnprocessableEntityResponse({
    description: `FILTRO_INVALIDO (con el nombre del filtro) o REPORTE_DEMASIADO_GRANDE: más de ${MAXIMO_FILAS_SINCRONO} filas, acote los filtros`,
  })
  async ejecutar(@Param('codigo') codigo: string, @Body() cuerpo: unknown): Promise<ResultadoReporteDto> {
    return resultadoReporteDto(await this.ejecutarReporte.ejecutar(codigo, solicitudDe(cuerpo)));
  }
}
