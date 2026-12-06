import { applyDecorators, Controller, Get, HttpCode, HttpStatus, Inject, Logger, Param, Post, Query, Res, UseFilters } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { ConsultarComprobanteMonitor } from '../application/monitor/consultar-comprobante-monitor.js';
import { ContarComprobantesPorEstado } from '../application/monitor/contar-comprobantes-por-estado.js';
import { ExportarComprobantes } from '../application/monitor/exportar-comprobantes.js';
import { ListarComprobantesMonitor } from '../application/monitor/listar-comprobantes-monitor.js';
import { ObtenerUrlArchivoCpe, type ArchivoCpe } from '../application/monitor/obtener-url-archivo-cpe.js';
import { ReenviarComprobante } from '../application/monitor/reenviar-comprobante.js';
import { FABRICA_ESCRITOR_MONITOR, type EscritorMonitor, type FabricaEscritorMonitor } from '../application/ports/escritor-monitor.js';
import { ESTADOS_COMPROBANTE } from '../domain/comprobante/tipo-comprobante.js';
import {
  MAXIMO_DIAS_RANGO,
  MAXIMO_FILAS_EXPORTACION,
  TAMANO_PAGINA_DEFECTO,
  TAMANO_PAGINA_MAXIMO,
  TIPOS_MONITOR,
  type FiltroMonitor,
} from '../domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../domain/permisos-fe.js';
import { RepresentacionUrlDto, representacionUrlDto } from './comprobantes.dto.js';
import { ErrorFeDto } from './emisores.dto.js';
import { ComprobantesFiltro, validar } from './emisores.http.js';
import {
  ComprobanteMonitorDetalleDto,
  comprobanteMonitorDetalleDto,
  ListadoMonitorDto,
  listadoMonitorDto,
  ReenvioSolicitadoDto,
  reenvioSolicitadoDto,
  TotalesMonitorDto,
  totalesMonitorDto,
} from './monitor.dto.js';

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EVENTO_EXPORTACION_ERROR = 'fe.monitor.exportacion.error';
const VERDADERO = 'true';

/** La respuesta de Express como destino del archivo. */
type RespuestaDescarga = NodeJS.WritableStream & {
  setHeader(nombre: string, valor: string): void;
  headersSent: boolean;
  destroy(error?: Error): void;
};

// Las fechas van sin forma: su ausencia, su orden y los 92 días dan RANGO_INVALIDO (422) en el dominio.
const EsquemaFiltroMonitor = z.object({
  fecha_desde: z.string().trim().optional(),
  fecha_hasta: z.string().trim().optional(),
  sucursal_id: z.uuid().optional(),
  tipo: z.enum(TIPOS_MONITOR).optional(),
  estado: z.enum(ESTADOS_COMPROBANTE).optional(),
  vencido: z
    .enum([VERDADERO, 'false'])
    .transform((valor) => valor === VERDADERO)
    .optional(),
});
const EsquemaListaMonitor = EsquemaFiltroMonitor.extend({
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(TAMANO_PAGINA_MAXIMO).default(TAMANO_PAGINA_DEFECTO),
});
const EsquemaId = z.object({ id: z.uuid() });

function filtroDe(consulta: z.infer<typeof EsquemaFiltroMonitor>): FiltroMonitor {
  return {
    fechaDesde: consulta.fecha_desde ?? '',
    fechaHasta: consulta.fecha_hasta ?? '',
    sucursalId: consulta.sucursal_id,
    tipo: consulta.tipo,
    estado: consulta.estado,
    vencido: consulta.vencido,
  };
}

function nombreArchivoExportacion(desde: string, hasta: string): string {
  return `comprobantes-${desde.replaceAll('-', '')}-${hasta.replaceAll('-', '')}.xlsx`;
}

const DESCRIPCION_403 = 'SIN_PERMISO, SUCURSAL_NO_ASIGNADA o SUCURSAL_FUERA_DE_ALCANCE (sucursal_id de otra sucursal sin alcance TENANT)';
const DESCRIPCION_404 = 'COMPROBANTE_NO_ENCONTRADO: no existe en el tenant o es de otra sucursal fuera del alcance';
const DESCRIPCION_RANGO = `RANGO_INVALIDO: sin fecha_desde o fecha_hasta, en desorden o de más de ${MAXIMO_DIAS_RANGO} días`;

/** Filtros comunes de la lista, los totales y la exportación (TR-RF-063). */
const FiltrosDelMonitor = () =>
  applyDecorators(
    ApiQuery({ name: 'fecha_desde', required: true, example: '2026-11-01', description: 'Fecha de emisión, incluida' }),
    ApiQuery({ name: 'fecha_hasta', required: true, example: '2026-11-30', description: `Incluida; ${MAXIMO_DIAS_RANGO} días como máximo` }),
    ApiQuery({ name: 'sucursal_id', required: false, description: 'Sin alcance TENANT solo la de X-Sucursal-Id' }),
    ApiQuery({ name: 'tipo', required: false, enum: TIPOS_MONITOR }),
    ApiQuery({ name: 'estado', required: false, enum: ESTADOS_COMPROBANTE }),
    ApiQuery({ name: 'vencido', required: false, type: Boolean, description: 'Pasó el plazo de envío (calendario de reintentos)' }),
    ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA: sucursal_id, tipo, estado, vencido o la página no son válidos' }),
    ApiUnprocessableEntityResponse({ type: ErrorFeDto, description: DESCRIPCION_RANGO }),
  );

/** Descarga del XML firmado o del CDR. */
const DescargaArchivoCpe = (archivo: ArchivoCpe) =>
  applyDecorators(
    Permiso(PERMISOS_FE.monitorear),
    ApiParam({ name: 'id', format: 'uuid' }),
    ApiOkResponse({ type: RepresentacionUrlDto, description: `URL firmada de 900 s que descarga el ${archivo} como adjunto (TR-RN-027)` }),
    ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA (id no es uuid)' }),
    ApiNotFoundResponse({ type: ErrorFeDto, description: `${DESCRIPCION_404}, o ARCHIVO_CPE_NO_DISPONIBLE: el comprobante no tiene ${archivo}` }),
  );

/**
 * Monitor de comprobantes electrónicos (spec 57, TR-RF-063): pendientes y rechazados, sus intentos y el reenvío manual.
 * Con alcance TENANT del permiso se ve todo el tenant; sin él, solo la sucursal de X-Sucursal-Id (patrón del 20b).
 */
@ApiTags('facturacion-electronica')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({ description: DESCRIPCION_403 })
@UseFilters(ComprobantesFiltro)
@Controller('fe/monitor/comprobantes')
export class MonitorController {
  private readonly logger = new Logger('MonitorFe');

  constructor(
    @Inject(ListarComprobantesMonitor) private readonly listarComprobantes: ListarComprobantesMonitor,
    @Inject(ContarComprobantesPorEstado) private readonly contarPorEstado: ContarComprobantesPorEstado,
    @Inject(ConsultarComprobanteMonitor) private readonly consultarComprobante: ConsultarComprobanteMonitor,
    @Inject(ReenviarComprobante) private readonly reenviarComprobante: ReenviarComprobante,
    @Inject(ObtenerUrlArchivoCpe) private readonly obtenerUrlArchivo: ObtenerUrlArchivoCpe,
    @Inject(ExportarComprobantes) private readonly exportarComprobantes: ExportarComprobantes,
    @Inject(FABRICA_ESCRITOR_MONITOR) private readonly crearEscritor: FabricaEscritorMonitor,
  ) {}

  @Get()
  @Permiso(PERMISOS_FE.monitorear)
  @FiltrosDelMonitor()
  @ApiQuery({ name: 'pagina', required: false, example: 1 })
  @ApiQuery({ name: 'tamano', required: false, example: TAMANO_PAGINA_DEFECTO, description: `Máximo ${TAMANO_PAGINA_MAXIMO}` })
  @ApiOkResponse({ type: ListadoMonitorDto, description: 'Por fecha de emisión descendente, con la respuesta de SUNAT y los intentos (TR-CA-159)' })
  async listar(@Query() consulta: unknown): Promise<ListadoMonitorDto> {
    const { pagina, tamano, ...filtros } = validar(EsquemaListaMonitor, consulta);
    return listadoMonitorDto(await this.listarComprobantes.ejecutar(filtroDe(filtros), { pagina, tamano }));
  }

  // Antes de ':id': si no, «totales» y «exportacion» se tomarían como un id.
  @Get('totales')
  @Permiso(PERMISOS_FE.monitorear)
  @FiltrosDelMonitor()
  @ApiOkResponse({ type: TotalesMonitorDto, description: 'Cantidad por estado con los mismos filtros que la lista, sin el de estado' })
  async totales(@Query() consulta: unknown): Promise<TotalesMonitorDto> {
    return totalesMonitorDto(await this.contarPorEstado.ejecutar(filtroDe(validar(EsquemaFiltroMonitor, consulta))));
  }

  @Get('exportacion')
  @Permiso(PERMISOS_FE.exportar)
  @FiltrosDelMonitor()
  @ApiProduces(TIPO_XLSX)
  @ApiOkResponse({ description: 'Hoja «Comprobantes» en XLSX con los mismos filtros que la lista. Queda una fila plat.fe.exportar' })
  @ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA (plat.fe.exportar es sensible, TR-RN-009)' })
  @ApiUnprocessableEntityResponse({ type: ErrorFeDto, description: `${DESCRIPCION_RANGO}, o EXPORTACION_DEMASIADO_GRANDE: más de ${MAXIMO_FILAS_EXPORTACION} filas` })
  @ApiServiceUnavailableResponse({ type: ErrorFeDto, description: 'AUDITORIA_NO_DISPONIBLE: no se pudo registrar la exportación; no se envía archivo' })
  async exportar(@Query() consulta: unknown, @Res() respuesta: RespuestaDescarga): Promise<void> {
    const filtro = filtroDe(validar(EsquemaFiltroMonitor, consulta));
    const escritor = this.escritorConCabeceras(respuesta, filtro.fechaDesde, filtro.fechaHasta);
    try {
      await this.exportarComprobantes.ejecutar(filtro, escritor);
    } catch (error) {
      if (!respuesta.headersSent) throw error;
      // El archivo ya empezó a salir: se corta la conexión. La fila de auditoría queda (se intentó exportar).
      this.logger.error({ evento: EVENTO_EXPORTACION_ERROR, error: error instanceof Error ? error.name : typeof error });
      respuesta.destroy();
    }
  }

  @Get(':id')
  @Permiso(PERMISOS_FE.monitorear)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ComprobanteMonitorDetalleDto, description: 'Con observaciones, los intentos de envío y el calendario de reintentos' })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA (id no es uuid)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: DESCRIPCION_404 })
  async consultar(@Param() parametros: unknown): Promise<ComprobanteMonitorDetalleDto> {
    const { id } = validar(EsquemaId, parametros);
    return comprobanteMonitorDetalleDto(await this.consultarComprobante.ejecutar(id));
  }

  @Post(':id/reenvio')
  @Permiso(PERMISOS_FE.reenviar)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiAcceptedResponse({
    type: ReenvioSolicitadoDto,
    description:
      'Encolado en fe-envios con el mismo serie-número; el envío es asíncrono y, si falla, sigue el calendario de reintentos. ' +
      'Dos reenvíos sin un intento nuevo en medio encolan un solo trabajo. Queda auditado (fe.comprobante.reenviado)',
  })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA (id no es uuid)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: DESCRIPCION_404 })
  @ApiUnprocessableEntityResponse({
    type: ErrorFeDto,
    description:
      'COMPROBANTE_RECHAZADO_NO_REENVIABLE («Un comprobante rechazado no se reenvía; emita uno nuevo corregido», TR-CA-160) o ' +
      'COMPROBANTE_NO_REENVIABLE (otro estado que PENDIENTE_ENVIO, o modo RESUMEN)',
  })
  async reenviar(@Param() parametros: unknown): Promise<ReenvioSolicitadoDto> {
    const { id } = validar(EsquemaId, parametros);
    return reenvioSolicitadoDto(await this.reenviarComprobante.ejecutar(id));
  }

  @Get(':id/xml')
  @DescargaArchivoCpe('XML')
  xml(@Param() parametros: unknown): Promise<RepresentacionUrlDto> {
    return this.urlDe(parametros, 'XML');
  }

  @Get(':id/cdr')
  @DescargaArchivoCpe('CDR')
  cdr(@Param() parametros: unknown): Promise<RepresentacionUrlDto> {
    return this.urlDe(parametros, 'CDR');
  }

  private async urlDe(parametros: unknown, archivo: ArchivoCpe): Promise<RepresentacionUrlDto> {
    const { id } = validar(EsquemaId, parametros);
    const { url, expiraEn } = await this.obtenerUrlArchivo.ejecutar(id, archivo);
    return representacionUrlDto(url, expiraEn);
  }

  /** Las cabeceras de descarga van recién al abrir el archivo: antes, un 4xx o 503 sale como JSON. */
  private escritorConCabeceras(respuesta: RespuestaDescarga, desde: string, hasta: string): EscritorMonitor {
    const escritor = this.crearEscritor(respuesta);
    return {
      abrir: () => {
        respuesta.setHeader('Content-Type', TIPO_XLSX);
        respuesta.setHeader('Content-Disposition', `attachment; filename="${nombreArchivoExportacion(desde, hasta)}"`);
        escritor.abrir();
      },
      escribir: (comprobantes) => escritor.escribir(comprobantes),
      terminar: () => escritor.terminar(),
    };
  }
}
