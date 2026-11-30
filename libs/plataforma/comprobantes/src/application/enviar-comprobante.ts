import type { Clock, EventPublisher, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import { respuestaFinalDe, type ArchivosRespuesta, type RespuestaFinal } from '../domain/comprobante/respuesta-comprobante.js';
import { ESTADO_INICIAL_COMPROBANTE } from '../domain/comprobante/tipo-comprobante.js';
import type { ResultadoEnvio } from '../domain/envio/intento-envio.js';
import { ZONA_HORARIA_EMISION } from '../domain/hora-lima.js';
import { esperaMinutos, esResultadoReintentable, type ResultadoReintentable } from '../domain/reintento/calendario-reintentos.js';
import { venceEnvioEn } from '../domain/reintento/plazo-envio.js';
import { ReintentoEnvio, type EntradaCalendario } from '../domain/reintento/reintento-envio.js';
import type { RespuestaPse, ResultadoPse } from '../domain/respuesta-pse.js';
import { ErrorTecnicoPseError } from './ejecutar-prueba-emisor.js';
import { insertarIntento, referenciaEnLog, type ResultadoIntento } from './intento-de-envio.js';
import type { ArchivosCpe } from './ports/archivos-cpe.js';
import { ORIGEN_CALENDARIO, type IntentoTrabajoEnvio, type TrabajoEnvioFe } from './ports/cola-envios-fe.js';
import type { PlazoEnvio } from './ports/plazo-envio.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import type { RepositorioEnvios } from './ports/repositorio-envios.js';
import type { RepositorioReintentos } from './ports/repositorio-reintentos.js';
import { consultaCdrDe, PrepararEnvio, type DependenciasPreparacionEnvio, type EnvioImpedido, type EnvioPreparado, type PreparacionEnvio } from './preparar-envio.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export { PROVEEDORES_CON_ENVIO } from './preparar-envio.js';

export const EVENTOS_LOG_ENVIO = {
  resultado: 'fe.envio.resultado',
  credencialInvalida: 'fe.envio.credencial_invalida',
  noEnviado: 'fe.envio.no_enviado',
  /** Spec 56: el comprobante entró o siguió en el calendario de reintentos. */
  reintentoAgendado: 'fe.envio.reintento_agendado',
  /** Spec 56: crítico, una sola vez por comprobante; va a Sentry. */
  plazoVencido: 'fe.envio.plazo_vencido',
  /** Spec 56b: el envío respondió 1033 y se consultó el CDR. */
  consultaCdr: 'fe.envio.consulta_cdr',
} as const;

export interface DependenciasEnvio extends DependenciasPreparacionEnvio {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  publicador: EventPublisher;
  comprobantes: RepositorioComprobantes;
  envios: RepositorioEnvios;
  archivos: ArchivosCpe;
  reintentos: RepositorioReintentos;
  plazo: PlazoEnvio;
  informar: Registrar;
  avisar: Registrar;
  /** Error crítico: log y Sentry (REPORTADOR_ERRORES). */
  alertar: Registrar;
}

interface RespuestaMedida {
  respuesta: RespuestaPse;
  duracionMs: number;
}

/** Sin calendario: el intento se anota y nada más (BullMQ relanza, o sigue una consulta del CDR). */
const SIN_CALENDARIO = null;

/** EN_PROCESO no cierra el envío ni es un resultado de fe.envio: se anota como técnico y se reintenta. */
function resultadoDeEnvio(resultado: ResultadoPse): ResultadoEnvio {
  return resultado === 'EN_PROCESO' || resultado === 'NO_EXISTE' || resultado === 'CONSULTA_NO_DISPONIBLE' ? 'ERROR_TECNICO' : resultado;
}

/** El calendario fija la espera de un trabajo suyo; los del envío inicial los reintenta BullMQ hasta el último. */
function seRelanza(resultado: ResultadoEnvio, origen: TrabajoEnvioFe['origen'], intento: IntentoTrabajoEnvio): boolean {
  return resultado === 'ERROR_TECNICO' && origen !== ORIGEN_CALENDARIO && !intento.esUltimo;
}

function calendarioDe(resultado: ResultadoEnvio): ResultadoReintentable | null {
  return esResultadoReintentable(resultado) ? resultado : SIN_CALENDARIO;
}

/**
 * Spec 56b: una consulta que no cerró nada se anota como CONSULTA_CDR. Con NO_EXISTE el comprobante vuelve al
 * calendario como ERROR_TECNICO (se reenvía); si la consulta falló o no hay servicio, sigue como YA_REGISTRADO.
 */
function calendarioDeLaConsulta(respuesta: RespuestaPse): ResultadoReintentable {
  return respuesta.resultado === 'NO_EXISTE' ? 'ERROR_TECNICO' : 'YA_REGISTRADO';
}

/**
 * TR-RF-059, procesador de `fe-envios` con el contexto del tenant del trabajo. Envía el comprobante PENDIENTE_ENVIO
 * con el adaptador del emisor, fuera de toda transacción. Con una respuesta final guarda primero el XML y el CDR en
 * ARC y después, en una transacción, el estado, el intento y `cpe.aceptado` o `cpe.rechazado`: si ARC falla, el
 * estado se registra igual (estado primero, archivo después) y nunca se reenvía un comprobante respondido.
 * ERROR_TECNICO se reintenta con BullMQ; agotado, igual que CREDENCIAL_INVALIDA y NO_ENVIADO, el comprobante queda
 * PENDIENTE_ENVIO y entra al calendario de reintentos (spec 56) en la misma transacción que el intento. Una respuesta
 * final resuelve el calendario. YA_REGISTRADO (1033, spec 56b) anota el intento y consulta enseguida el CDR.
 */
export class EnviarComprobante {
  private readonly preparacion: PrepararEnvio;

  constructor(private readonly dependencias: DependenciasEnvio) {
    this.preparacion = new PrepararEnvio(dependencias);
  }

  ejecutar(trabajo: TrabajoEnvioFe, intento: IntentoTrabajoEnvio): Promise<void> {
    return this.dependencias.contexto.run({ tenantId: trabajo.tenantId }, () => this.procesar(trabajo, intento));
  }

  private async procesar({ comprobanteId, origen }: TrabajoEnvioFe, intento: IntentoTrabajoEnvio): Promise<void> {
    const preparacion = await this.dependencias.unidadDeTrabajo.run(() => this.preparar(comprobanteId));
    if (preparacion === null) return;
    if ('impedido' in preparacion) return this.registrarImpedido(preparacion.impedido);
    const { envio } = preparacion;
    const medida = await this.enviar(envio);
    if (medida.respuesta.resultado === 'YA_REGISTRADO') return this.resolverYaRegistrado(envio, medida);
    return this.registrarRespuesta(envio, medida, origen, intento);
  }

  /** null si el comprobante ya no espera envío (otro trabajo lo respondió) o va en el resumen diario (spec 55). */
  private async preparar(comprobanteId: string): Promise<PreparacionEnvio | null> {
    const comprobante = await this.dependencias.comprobantes.porId(comprobanteId);
    if (!comprobante || comprobante.datos.estado !== ESTADO_INICIAL_COMPROBANTE || comprobante.datos.modoEnvio === 'RESUMEN') return null;
    return this.preparacion.preparar(comprobante);
  }

  private enviar(envio: EnvioPreparado): Promise<RespuestaMedida> {
    return this.medirEInformar(envio, EVENTOS_LOG_ENVIO.resultado, () => envio.adaptador.enviarComprobante(envio.credenciales, envio.documento));
  }

  private async medirEInformar(envio: EnvioPreparado, evento: string, llamarProveedor: () => Promise<RespuestaPse>): Promise<RespuestaMedida> {
    const { reloj, informar } = this.dependencias;
    const inicio = reloj.now().getTime();
    const respuesta = await llamarProveedor();
    const duracionMs = reloj.now().getTime() - inicio;
    informar(evento, { ...referenciaEnLog(envio.comprobante), proveedor: envio.proveedor, resultado: respuesta.resultado, codigo: respuesta.codigo, duracion_ms: duracionMs });
    return { respuesta, duracionMs };
  }

  private async registrarRespuesta(envio: EnvioPreparado, { respuesta, duracionMs }: RespuestaMedida, origen: TrabajoEnvioFe['origen'], intento: IntentoTrabajoEnvio): Promise<void> {
    const final = respuestaFinalDe(respuesta);
    if (final) return this.registrarFinal(envio, respuesta, final, duracionMs);
    const resultado = resultadoDeEnvio(respuesta.resultado);
    if (resultado === 'CREDENCIAL_INVALIDA') this.avisarCredencialInvalida(envio, respuesta);
    const registro: ResultadoIntento = { ...respuesta, resultado, duracionMs };
    if (!seRelanza(resultado, origen, intento)) return this.registrarIntento(envio.comprobante, envio.proveedor, registro, calendarioDe(resultado));
    await this.registrarIntento(envio.comprobante, envio.proveedor, registro, SIN_CALENDARIO);
    throw new ErrorTecnicoPseError();
  }

  /**
   * Spec 56b: el 1033 sale cuando el worker cayó entre el envío y la transacción. Con una respuesta final de la
   * consulta se registra como cualquier respuesta final, con el XML que se acaba de enviar y el CDR de la consulta.
   */
  private async resolverYaRegistrado(envio: EnvioPreparado, { respuesta, duracionMs }: RespuestaMedida): Promise<void> {
    await this.registrarIntento(envio.comprobante, envio.proveedor, { ...respuesta, resultado: 'YA_REGISTRADO', duracionMs }, SIN_CALENDARIO);
    const consulta = await this.consultarCdr(envio);
    const conElXmlEnviado: RespuestaPse = { ...consulta.respuesta, xmlFirmado: respuesta.xmlFirmado, hash: respuesta.hash };
    const final = respuestaFinalDe(conElXmlEnviado);
    if (final) return this.registrarFinal(envio, conElXmlEnviado, final, consulta.duracionMs);
    const registro: ResultadoIntento = { ...consulta.respuesta, resultado: 'CONSULTA_CDR', duracionMs: consulta.duracionMs };
    return this.registrarIntento(envio.comprobante, envio.proveedor, registro, calendarioDeLaConsulta(consulta.respuesta));
  }

  private consultarCdr(envio: EnvioPreparado): Promise<RespuestaMedida> {
    return this.medirEInformar(envio, EVENTOS_LOG_ENVIO.consultaCdr, () => envio.adaptador.consultarCdr(envio.credenciales, consultaCdrDe(envio.documento)));
  }

  private async registrarImpedido({ comprobante, proveedor, motivo }: EnvioImpedido): Promise<void> {
    this.dependencias.avisar(EVENTOS_LOG_ENVIO.noEnviado, { ...referenciaEnLog(comprobante), proveedor, motivo });
    const resultado: ResultadoIntento = { resultado: 'NO_ENVIADO', codigo: motivo, descripcion: null, duracionMs: null };
    await this.registrarIntento(comprobante, proveedor, resultado, 'NO_ENVIADO');
  }

  private avisarCredencialInvalida(envio: EnvioPreparado, respuesta: RespuestaPse): void {
    this.dependencias.avisar(EVENTOS_LOG_ENVIO.credencialInvalida, { ...referenciaEnLog(envio.comprobante), proveedor: envio.proveedor, codigo: respuesta.codigo });
  }

  /** Con el calendario, el intento y el reintento van en la misma transacción; el log crítico sale después del commit. */
  private async registrarIntento(comprobante: Comprobante, proveedor: string, resultado: ResultadoIntento, agendarComo: ResultadoReintentable | null): Promise<void> {
    const vencioAhora = await this.dependencias.unidadDeTrabajo.run(async () => {
      await insertarIntento(this.dependencias, comprobante.id, proveedor, resultado);
      if (agendarComo === SIN_CALENDARIO) return false;
      return this.agendarReintento(comprobante, agendarComo);
    });
    if (vencioAhora) this.alertarPlazoVencido(comprobante);
  }

  /** Upsert del calendario. Devuelve `true` si con este fallo el comprobante pasó el plazo de envío. */
  private async agendarReintento(comprobante: Comprobante, resultado: ResultadoReintentable): Promise<boolean> {
    const { reintentos, reloj } = this.dependencias;
    const ahora = reloj.now();
    const existente = await reintentos.porComprobante(comprobante.id);
    if (existente) {
      const versionLeida = existente.datos.version;
      const vencioAhora = existente.registrarFallo(resultado, ahora);
      await reintentos.guardar(existente, versionLeida);
      this.informarReintento(comprobante, existente);
      return vencioAhora;
    }
    const nuevo = ReintentoEnvio.iniciar(await this.entradaCalendario(comprobante, resultado), ahora);
    await reintentos.guardar(nuevo, null);
    this.informarReintento(comprobante, nuevo);
    return nuevo.datos.vencido;
  }

  /** El plazo se lee de la empresa al entrar: cambiar el parámetro afecta a los que entran después. */
  private async entradaCalendario(comprobante: Comprobante, resultado: ResultadoReintentable): Promise<EntradaCalendario> {
    const { id, tenantId, empresaId, fechaEmision } = comprobante.datos;
    const plazoDias = await this.dependencias.plazo.dias(empresaId);
    return { comprobanteId: id, tenantId, resultado, venceEnvioEn: venceEnvioEn(fechaEmision, plazoDias, ZONA_HORARIA_EMISION) };
  }

  private informarReintento(comprobante: Comprobante, reintento: ReintentoEnvio): void {
    const { intentos, ultimoResultado, proximoIntentoEn } = reintento.datos;
    this.dependencias.informar(EVENTOS_LOG_ENVIO.reintentoAgendado, {
      ...referenciaEnLog(comprobante),
      intentos,
      resultado: ultimoResultado,
      espera_min: esperaMinutos(ultimoResultado, intentos),
      proximo_intento_en: proximoIntentoEn.toISOString(),
    });
  }

  private alertarPlazoVencido(comprobante: Comprobante): void {
    this.dependencias.alertar(EVENTOS_LOG_ENVIO.plazoVencido, referenciaEnLog(comprobante));
  }

  /** Relee el comprobante: si otro trabajo ya lo respondió, no hace nada. El intento y el evento van en la misma transacción. */
  private async registrarFinal(envio: EnvioPreparado, respuesta: RespuestaPse, final: RespuestaFinal, duracionMs: number): Promise<void> {
    const archivos = await this.guardarArchivos(envio, respuesta);
    const { unidadDeTrabajo, comprobantes, publicador, reloj } = this.dependencias;
    await unidadDeTrabajo.run(async () => {
      const actual = await comprobantes.porId(envio.comprobante.id);
      if (actual?.datos.estado !== ESTADO_INICIAL_COMPROBANTE) return;
      const versionLeida = actual.datos.version;
      actual.registrarRespuesta(final, archivos, reloj.now());
      await comprobantes.actualizarRespuesta(actual, versionLeida);
      await insertarIntento(this.dependencias, actual.id, envio.proveedor, { ...respuesta, resultado: final.resultado, duracionMs });
      await this.resolverReintento(actual.id);
      for (const evento of actual.extraerEventos()) await publicador.publish(evento);
    });
  }

  private async resolverReintento(comprobanteId: string): Promise<void> {
    const { reintentos, reloj } = this.dependencias;
    const reintento = await reintentos.porComprobante(comprobanteId);
    if (reintento?.datos.estado !== 'PENDIENTE') return;
    const versionLeida = reintento.datos.version;
    reintento.resolver(reloj.now());
    await reintentos.guardar(reintento, versionLeida);
  }

  private async guardarArchivos({ comprobante, documento }: EnvioPreparado, { xmlFirmado, cdr }: RespuestaPse): Promise<ArchivosRespuesta> {
    const { archivos } = this.dependencias;
    return {
      xmlArchivoId: xmlFirmado ? await archivos.guardarXml(comprobante.id, documento, xmlFirmado) : null,
      cdrArchivoId: cdr ? await archivos.guardarCdr(comprobante.id, documento, cdr) : null,
    };
  }
}
