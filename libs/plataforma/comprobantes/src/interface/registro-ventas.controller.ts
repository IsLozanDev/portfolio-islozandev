import { Controller, Get, Inject, Logger, Query, Res, UseFilters } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { FABRICA_ESCRITOR_REGISTRO, type EscritorRegistroVentas, type FabricaEscritorRegistro } from '../application/ports/escritor-registro-ventas.js';
import { ExportarRegistroVentas } from '../application/registro-ventas/exportar-registro-ventas.js';
import { MAXIMO_FILAS_EXPORTACION } from '../domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../domain/permisos-fe.js';
import { FORMATOS_REGISTRO, type FormatoRegistro } from '../domain/registro-ventas/estados-registro.js';
import { ErrorFeDto } from './emisores.dto.js';
import { ComprobantesFiltro, validar } from './emisores.http.js';

const TIPO_POR_FORMATO: Record<FormatoRegistro, string> = {
  SIRE_TXT: 'text/plain; charset=utf-8',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const EVENTO_EXPORTACION_ERROR = 'fe.registro_ventas.exportacion.error';

/** La respuesta de Express como destino del archivo. */
type RespuestaDescarga = NodeJS.WritableStream & {
  setHeader(nombre: string, valor: string): void;
  headersSent: boolean;
  destroy(error?: Error): void;
};

// El periodo va sin forma: si no es AAAA-MM, PERIODO_INVALIDO (422) en el dominio, como el rango del monitor.
const EsquemaRegistroVentas = z.object({
  empresa_id: z.uuid(),
  periodo: z.string().trim(),
  formato: z.enum(FORMATOS_REGISTRO),
});

/** Registro de ventas electrónico (spec 119, TR-RF-064): TXT de reemplazo de la propuesta RVIE de SIRE o XLSX. */
@ApiTags('facturacion-electronica')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (falta plat.fe.registro_ventas) o SUCURSAL_NO_ASIGNADA' })
@UseFilters(ComprobantesFiltro)
@Controller('fe/registro-ventas')
export class RegistroVentasController {
  private readonly logger = new Logger('RegistroVentasFe');

  constructor(
    @Inject(ExportarRegistroVentas) private readonly exportarRegistroVentas: ExportarRegistroVentas,
    @Inject(FABRICA_ESCRITOR_REGISTRO) private readonly crearEscritor: FabricaEscritorRegistro,
  ) {}

  @Get()
  @Permiso(PERMISOS_FE.registroVentas)
  @ApiQuery({ name: 'empresa_id', required: true, description: 'Empresa del tenant con emisor electrónico' })
  @ApiQuery({ name: 'periodo', required: true, example: '2026-11', description: 'AAAA-MM: fecha de emisión dentro del mes' })
  @ApiQuery({ name: 'formato', required: true, enum: FORMATOS_REGISTRO })
  @ApiProduces(TIPO_POR_FORMATO.SIRE_TXT, TIPO_POR_FORMATO.XLSX)
  @ApiOkResponse({
    description:
      'SIRE_TXT: TXT de reemplazo de la propuesta RVIE (33 campos por línea, CRLF, UTF-8), con el nombre de la norma ' +
      '(LE{ruc}{AAAAMM}00140400021{1|0}12.txt; vacío y con 0 si no hubo operaciones). XLSX: hojas «Detalle» y «Resumen». ' +
      'Facturas, boletas y notas ACEPTADO, ACEPTADO_CON_OBSERVACIONES y ANULADO (en cero). Queda una fila plat.fe.registro_ventas',
  })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA: empresa_id no es uuid o formato no es SIRE_TXT ni XLSX' })
  @ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA (plat.fe.registro_ventas es sensible, TR-RN-009)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'EMPRESA_NO_ENCONTRADA (también si es de otro tenant) o EMISOR_NO_ENCONTRADO' })
  @ApiUnprocessableEntityResponse({
    type: ErrorFeDto,
    description: `PERIODO_INVALIDO (no es AAAA-MM) o EXPORTACION_DEMASIADO_GRANDE: más de ${MAXIMO_FILAS_EXPORTACION} filas`,
  })
  @ApiServiceUnavailableResponse({ type: ErrorFeDto, description: 'AUDITORIA_NO_DISPONIBLE: no se pudo registrar la exportación; no se envía archivo' })
  async exportar(@Query() consulta: unknown, @Res() respuesta: RespuestaDescarga): Promise<void> {
    const { empresa_id: empresaId, periodo, formato } = validar(EsquemaRegistroVentas, consulta);
    const escritor = this.escritorConCabeceras(respuesta, formato);
    try {
      await this.exportarRegistroVentas.ejecutar({ empresaId, periodo, formato }, escritor);
    } catch (error) {
      if (!respuesta.headersSent) throw error;
      // El archivo ya empezó a salir: se corta la conexión. La fila de auditoría queda (se intentó exportar).
      this.logger.error({ evento: EVENTO_EXPORTACION_ERROR, error: error instanceof Error ? error.name : typeof error });
      respuesta.destroy();
    }
  }

  /** Las cabeceras de descarga van recién al abrir el archivo: antes, un 4xx o 503 sale como JSON. */
  private escritorConCabeceras(respuesta: RespuestaDescarga, formato: FormatoRegistro): EscritorRegistroVentas {
    const escritor = this.crearEscritor(formato, respuesta);
    return {
      abrir: (cabecera) => {
        respuesta.setHeader('Content-Type', TIPO_POR_FORMATO[formato]);
        respuesta.setHeader('Content-Disposition', `attachment; filename="${cabecera.nombreArchivo}"`);
        escritor.abrir(cabecera);
      },
      escribir: (filas) => escritor.escribir(filas),
      terminar: (resumen) => escritor.terminar(resumen),
    };
  }
}
