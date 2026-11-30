import type { Clock, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import { esEstadoFinal } from '../domain/comprobante/tipo-comprobante.js';
import { fueAceptado, type RespuestaPse } from '../domain/respuesta-pse.js';
import { insertarIntento, referenciaEnLog } from './intento-de-envio.js';
import type { ArchivosCpe } from './ports/archivos-cpe.js';
import type { ComprobanteSinCdr, ComprobantesSinCdr } from './ports/comprobantes-sin-cdr.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import type { RepositorioEnvios } from './ports/repositorio-envios.js';
import { consultaCdrDe, PrepararEnvio, type DependenciasPreparacionEnvio, type EnvioPreparado, type PreparacionEnvio } from './preparar-envio.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/** Por barrido horario (spec 56b). */
export const LIMITE_CDR_FALTANTE = 100;
/** Un comprobante respondido hace menos puede tener aún la subida a ARC en curso. */
export const ESPERA_CDR_FALTANTE_MIN = 10;
const MILISEGUNDOS_POR_MINUTO = 60_000;

export const EVENTOS_LOG_CDR = {
  recuperado: 'fe.cdr.recuperado',
  /** Advertencia: se vuelve a intentar en el siguiente barrido, sin fin. */
  sigueFaltando: 'fe.cdr.sigue_faltando',
  recuperacionFallida: 'fe.cdr.recuperacion_fallida',
} as const;

export interface DependenciasRecuperarCdr extends DependenciasPreparacionEnvio {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  comprobantes: Pick<RepositorioComprobantes, 'porId' | 'actualizarCdr'>;
  envios: RepositorioEnvios;
  archivos: Pick<ArchivosCpe, 'guardarCdr'>;
  sinCdr: ComprobantesSinCdr;
  informar: Registrar;
  avisar: Registrar;
}

export interface ResultadoRecuperacionCdr {
  consultados: number;
  recuperados: number;
}

interface Consulta {
  respuesta: RespuestaPse;
  duracionMs: number;
}

function faltaElCdr(comprobante: Comprobante): boolean {
  const { estado, respuesta } = comprobante.datos;
  return esEstadoFinal(estado) && respuesta?.cdrArchivoId === null;
}

/** Solo el nombre: el mensaje puede traer la URL de la base, de Redis o de SUNAT (TR-RNF-026). */
function nombreDe(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/**
 * Spec 56b: los comprobantes aceptados que quedaron sin CDR porque ARC falló tras la respuesta (spec 52). Consulta su
 * CDR, lo guarda en ARC y lo adjunta; cada consulta queda en fe.envio como CONSULTA_CDR. Sin CDR, advierte y el
 * siguiente barrido lo vuelve a intentar. Un fallo en uno no detiene los demás.
 */
export class RecuperarCdrFaltante {
  private readonly preparacion: PrepararEnvio;

  constructor(private readonly dependencias: DependenciasRecuperarCdr) {
    this.preparacion = new PrepararEnvio(dependencias);
  }

  async ejecutar(): Promise<ResultadoRecuperacionCdr> {
    const antes = new Date(this.dependencias.reloj.now().getTime() - ESPERA_CDR_FALTANTE_MIN * MILISEGUNDOS_POR_MINUTO);
    const pendientes = await this.dependencias.sinCdr.pendientes(antes, LIMITE_CDR_FALTANTE);
    let recuperados = 0;
    for (const pendiente of pendientes) {
      if (await this.recuperarSinDetener(pendiente)) recuperados += 1;
    }
    return { consultados: pendientes.length, recuperados };
  }

  private async recuperarSinDetener(pendiente: ComprobanteSinCdr): Promise<boolean> {
    try {
      return await this.dependencias.contexto.run({ tenantId: pendiente.tenantId }, () => this.recuperar(pendiente.comprobanteId));
    } catch (error) {
      this.dependencias.avisar(EVENTOS_LOG_CDR.recuperacionFallida, { comprobante_id: pendiente.comprobanteId, error: nombreDe(error) });
      return false;
    }
  }

  private async recuperar(comprobanteId: string): Promise<boolean> {
    const preparacion = await this.dependencias.unidadDeTrabajo.run(() => this.preparar(comprobanteId));
    if (preparacion === null) return false;
    if ('impedido' in preparacion) {
      const { comprobante, proveedor, motivo } = preparacion.impedido;
      this.dependencias.avisar(EVENTOS_LOG_CDR.sigueFaltando, { ...referenciaEnLog(comprobante), proveedor, motivo });
      return false;
    }
    const { envio } = preparacion;
    const consulta = await this.consultar(envio);
    const cdrArchivoId = await this.guardarCdr(envio, consulta.respuesta);
    const adjuntado = await this.registrar(envio, consulta, cdrArchivoId);
    this.informarResultado(envio, consulta.respuesta, adjuntado);
    return adjuntado;
  }

  /** null si otro barrido ya lo completó. */
  private async preparar(comprobanteId: string): Promise<PreparacionEnvio | null> {
    const comprobante = await this.dependencias.comprobantes.porId(comprobanteId);
    if (!comprobante || !faltaElCdr(comprobante)) return null;
    return this.preparacion.preparar(comprobante);
  }

  private async consultar(envio: EnvioPreparado): Promise<Consulta> {
    const { reloj } = this.dependencias;
    const inicio = reloj.now().getTime();
    const respuesta = await envio.adaptador.consultarCdr(envio.credenciales, consultaCdrDe(envio.documento));
    return { respuesta, duracionMs: reloj.now().getTime() - inicio };
  }

  /** Solo el CDR de una aceptación completa un comprobante aceptado: lo demás no corresponde y se reintenta. */
  private async guardarCdr({ comprobante, documento }: EnvioPreparado, { resultado, cdr }: RespuestaPse): Promise<string | null> {
    if (!cdr || !fueAceptado(resultado)) return null;
    return this.dependencias.archivos.guardarCdr(comprobante.id, documento, cdr);
  }

  /** El intento y el CDR van en la misma transacción. Devuelve `true` si adjuntó el CDR. */
  private registrar(envio: EnvioPreparado, { respuesta, duracionMs }: Consulta, cdrArchivoId: string | null): Promise<boolean> {
    const { unidadDeTrabajo, comprobantes, reloj } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      await insertarIntento(this.dependencias, envio.comprobante.id, envio.proveedor, { ...respuesta, resultado: 'CONSULTA_CDR', duracionMs });
      if (cdrArchivoId === null) return false;
      const actual = await comprobantes.porId(envio.comprobante.id);
      if (!actual || !faltaElCdr(actual)) return false;
      const versionLeida = actual.datos.version;
      actual.adjuntarCdrRecuperado(cdrArchivoId, reloj.now());
      await comprobantes.actualizarCdr(actual, versionLeida);
      return true;
    });
  }

  /** TR-RNF-026: sin el CDR, las credenciales ni datos del adquirente. */
  private informarResultado(envio: EnvioPreparado, respuesta: RespuestaPse, adjuntado: boolean): void {
    const datos = { ...referenciaEnLog(envio.comprobante), proveedor: envio.proveedor, resultado: respuesta.resultado, codigo: respuesta.codigo };
    if (adjuntado) this.dependencias.informar(EVENTOS_LOG_CDR.recuperado, datos);
    else this.dependencias.avisar(EVENTOS_LOG_CDR.sigueFaltando, datos);
  }
}
