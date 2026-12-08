import { AuditoriaNoDisponibleError, ExportacionDemasiadoGrandeError, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import { EmisorNoEncontradoError } from '../../domain/errores.js';
import { MAXIMO_FILAS_EXPORTACION } from '../../domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import { nombreArchivoRegistro } from '../../domain/registro-ventas/archivo-registro.js';
import type { FormatoRegistro } from '../../domain/registro-ventas/estados-registro.js';
import type { GeneradorRegistro } from '../../domain/registro-ventas/estructura-rvie.js';
import { filaDelRegistro, type ComprobanteDelRegistro, type FilaRegistroVentas } from '../../domain/registro-ventas/fila-registro-ventas.js';
import { validarPeriodo, type Periodo } from '../../domain/registro-ventas/periodo.js';
import { AcumuladorResumen } from '../../domain/registro-ventas/resumen-registro.js';
import { ENTIDAD_COMPROBANTE } from '../emitir-comprobante-auditado.js';
import type { EmpresaEmisoraPort } from '../ports/empresa-emisora.port.js';
import type { CabeceraRegistro, EscritorRegistroVentas } from '../ports/escritor-registro-ventas.js';
import type { ConsultaRegistroVentas, ConteoRegistroVentas, LecturaRegistroVentas } from '../ports/lectura-registro-ventas.js';
import type { CatalogosSunat } from '../ports/reglas-emision.js';
import type { RepositorioEmisores } from '../ports/repositorio-emisores.js';

export const EVENTO_AUDITORIA_REGISTRO_ERROR = 'fe.registro_ventas.auditoria_error';
const ENTIDAD_EXPORTADA = { entidadTipo: ENTIDAD_COMPROBANTE, entidadId: 'registro_ventas' } as const;
/** Si CAT ya no tiene el tipo de documento, el campo 11 va vacío en vez de inventar un código. */
const SIN_CODIGO_SUNAT = '';

export interface SolicitudRegistroVentas {
  empresaId: string;
  /** `AAAA-MM`. */
  periodo: string;
  formato: FormatoRegistro;
}

export interface DependenciasRegistroVentas {
  unidadDeTrabajo: UnitOfWork;
  empresas: Pick<EmpresaEmisoraPort, 'obtener'>;
  emisores: Pick<RepositorioEmisores, 'porEmpresa'>;
  catalogos: Pick<CatalogosSunat, 'codigoSunatTipoDocumento'>;
  lectura: LecturaRegistroVentas;
  auditoria: Pick<AuditoriaPort, 'registrar'>;
  /** Log estructurado: solo el nombre del error, nunca documentos ni nombres de adquirentes (TR-RNF-026). */
  avisar: (mensaje: string, datos: Record<string, unknown>) => void;
}

interface Preparacion {
  consulta: ConsultaRegistroVentas;
  generador: GeneradorRegistro;
  conteo: ConteoRegistroVentas;
}

/**
 * TR-RF-064: el registro de ventas de una empresa y un periodo, síncrono y al vuelo como la exportación del monitor
 * (spec 57). Periodo, empresa y emisor se validan y el tope se aplica antes de auditar; la fila de auditoría queda
 * escrita en su propia transacción antes del primer byte: si no se puede escribir, no se exporta (TR-RN-047).
 */
export class ExportarRegistroVentas {
  constructor(private readonly dependencias: DependenciasRegistroVentas) {}

  async ejecutar(solicitud: SolicitudRegistroVentas, escritor: EscritorRegistroVentas): Promise<void> {
    const periodo = validarPeriodo(solicitud.periodo);
    const { consulta, generador, conteo } = await this.dependencias.unidadDeTrabajo.run(() => this.preparar(solicitud.empresaId, periodo));
    if (conteo.incluidos > MAXIMO_FILAS_EXPORTACION) throw new ExportacionDemasiadoGrandeError(conteo.incluidos, MAXIMO_FILAS_EXPORTACION);
    await this.auditar(solicitud, conteo);

    const cabecera: CabeceraRegistro = {
      generador,
      periodo,
      nombreArchivo: nombreArchivoRegistro(solicitud.formato, generador.ruc, periodo, conteo.incluidos > 0),
    };
    const acumulador = await this.escribir(consulta, cabecera, escritor);
    await escritor.terminar(acumulador.resumen(conteo.pendientes));
  }

  /** EmpresaNoEncontradaError (404) si no es del tenant; EmisorNoEncontradoError (404) si no tiene emisor. */
  private async preparar(empresaId: string, periodo: Periodo): Promise<Preparacion> {
    const { empresas, emisores, lectura } = this.dependencias;
    const empresa = await empresas.obtener(empresaId);
    if (!(await emisores.porEmpresa(empresaId))) throw new EmisorNoEncontradoError();
    const consulta = { empresaId, periodo };
    return { consulta, generador: { ruc: empresa.ruc, razonSocial: empresa.razonSocial }, conteo: await lectura.contar(consulta) };
  }

  private async escribir(consulta: ConsultaRegistroVentas, cabecera: CabeceraRegistro, escritor: EscritorRegistroVentas): Promise<AcumuladorResumen> {
    const { unidadDeTrabajo, lectura } = this.dependencias;
    const acumulador = new AcumuladorResumen();
    const codigosSunat = new Map<string, string>();
    escritor.abrir(cabecera);
    await unidadDeTrabajo.run(() =>
      lectura.recorrer(consulta, async (comprobantes) => {
        const filas = await this.filasDe(comprobantes, codigosSunat);
        acumulador.agregar(filas);
        await escritor.escribir(filas);
      }),
    );
    return acumulador;
  }

  private async filasDe(comprobantes: readonly ComprobanteDelRegistro[], codigosSunat: Map<string, string>): Promise<FilaRegistroVentas[]> {
    const filas: FilaRegistroVentas[] = [];
    for (const comprobante of comprobantes) {
      const codigoSunat = await this.codigoSunatDe(comprobante.adquirente.tipoDocumento, codigosSunat);
      filas.push(filaDelRegistro(comprobante, codigoSunat));
    }
    return filas;
  }

  /** El código SUNAT del cat. 06 se pide a CAT una vez por tipo de documento interno. */
  private async codigoSunatDe(tipoDocumento: string, codigosSunat: Map<string, string>): Promise<string> {
    const conocido = codigosSunat.get(tipoDocumento);
    if (conocido !== undefined) return conocido;
    const codigoSunat = (await this.dependencias.catalogos.codigoSunatTipoDocumento(tipoDocumento)) ?? SIN_CODIGO_SUNAT;
    codigosSunat.set(tipoDocumento, codigoSunat);
    return codigoSunat;
  }

  private async auditar(solicitud: SolicitudRegistroVentas, conteo: ConteoRegistroVentas): Promise<void> {
    const { unidadDeTrabajo, auditoria, avisar } = this.dependencias;
    const despues = { empresaId: solicitud.empresaId, periodo: solicitud.periodo, formato: solicitud.formato, filas: conteo.incluidos, excluidos: conteo.pendientes };
    try {
      await unidadDeTrabajo.run(() => auditoria.registrar({ accion: PERMISOS_FE.registroVentas, ...ENTIDAD_EXPORTADA, despues }));
    } catch (error) {
      avisar(EVENTO_AUDITORIA_REGISTRO_ERROR, { error: error instanceof Error ? error.name : typeof error });
      throw new AuditoriaNoDisponibleError();
    }
  }
}
