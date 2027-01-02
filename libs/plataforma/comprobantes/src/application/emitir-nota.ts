import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { CorrelativoPort, SeriesActivasPort } from '@vitrina/plataforma/correlativos';
import type { Clock, EventPublisher, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { fechaCalendarioDe } from '@vitrina/plataforma/org';
import { Comprobante } from '../domain/comprobante/comprobante.js';
import { formatearNumero, letraDeSerie, type TipoNotaComprobante } from '../domain/comprobante/tipo-comprobante.js';
import type { Emisor } from '../domain/emisor.js';
import {
  CodigoSunatInvalidoError,
  ComprobanteNoEncontradoError,
  EmisorNoEncontradoError,
  IdempotenciaConflictoError,
  SerieAmbiguaError,
  SerieNoCorrespondeError,
  SerieNotaNoConfiguradaError,
} from '../domain/errores.js';
import { exigirOrigenDeNota, prepararNota } from '../domain/nota/preparar-nota.js';
import { CATALOGO_TIPO_NOTA, formaDeNota, NOMBRE_NOTA } from '../domain/nota/tipo-nota.js';
import type { ReglasEntornoFe } from './dependencias-fe.js';
import { ENTIDAD_COMPROBANTE, reintentarSiConcurrente } from './emitir-comprobante-auditado.js';
import { lineasConGrupo } from './emitir-comprobante.js';
import type { ComprobanteEmitido, ComprobantePort, EmitirNotaComando } from './ports/comprobante.port.js';
import type { CatalogosSunat } from './ports/reglas-emision.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import type { RepositorioEmisores } from './ports/repositorio-emisores.js';
import { normalizarSolicitudNota, type SolicitudNota } from './solicitud-nota.js';
import { comprobanteEmitidoDe } from './vista-comprobante.js';

export const ACCIONES_NOTA: Readonly<Record<TipoNotaComprobante, string>> = {
  NOTA_CREDITO: 'fe.comprobante.nota_credito',
  NOTA_DEBITO: 'fe.comprobante.nota_debito',
};

const CAMPO_TIPO_NOTA = 'tipoNota';

export interface DependenciasNota {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  publicador: EventPublisher;
  auditoria: AuditoriaPort;
  emisores: RepositorioEmisores;
  series: SeriesActivasPort;
  correlativo: CorrelativoPort;
  catalogos: CatalogosSunat;
  comprobantes: RepositorioComprobantes;
  entorno: Pick<ReglasEntornoFe, 'produccionPermitida'>;
}

/**
 * TR-RF-055 y 056. En una transacción: idempotencia, origen bloqueado (FOR UPDATE), tipo de nota en CAT, líneas,
 * saldo, serie de nota y, al final, el número, el insert, los eventos y la auditoría. La fila del origen queda
 * bloqueada hasta el commit: una segunda nota sobre el mismo origen espera y valida con el saldo ya reducido.
 */
export class EmitirNota implements Pick<ComprobantePort, 'emitirNotaCredito' | 'emitirNotaDebito'> {
  constructor(private readonly dependencias: DependenciasNota) {}

  emitirNotaCredito(comando: EmitirNotaComando): Promise<ComprobanteEmitido> {
    return this.ejecutar(normalizarSolicitudNota('NOTA_CREDITO', comando));
  }

  emitirNotaDebito(comando: EmitirNotaComando): Promise<ComprobanteEmitido> {
    return this.ejecutar(normalizarSolicitudNota('NOTA_DEBITO', comando));
  }

  /** La entrada HTTP: su propia transacción y, si otra petición con la misma clave confirmó primero, un reintento que la devuelve. */
  ejecutarConReintento(tipo: TipoNotaComprobante, comando: EmitirNotaComando): Promise<ComprobanteEmitido> {
    const solicitud = normalizarSolicitudNota(tipo, comando);
    return reintentarSiConcurrente(() => this.ejecutar(solicitud));
  }

  private ejecutar(solicitud: SolicitudNota): Promise<ComprobanteEmitido> {
    const { unidadDeTrabajo, comprobantes } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const existente = await comprobantes.porClave(solicitud.comando.claveIdempotencia);
      if (existente) return this.repeticion(existente, solicitud);
      return this.emitirNueva(solicitud);
    });
  }

  private repeticion(existente: Comprobante, solicitud: SolicitudNota): ComprobanteEmitido {
    if (!existente.tieneLaHuella(solicitud.huella)) throw new IdempotenciaConflictoError();
    return comprobanteEmitidoDe(existente, true);
  }

  private async emitirNueva(solicitud: SolicitudNota): Promise<ComprobanteEmitido> {
    const { reloj, ids, contexto, catalogos, correlativo, comprobantes, publicador } = this.dependencias;
    const { tipo, comando } = solicitud;
    const origen = await comprobantes.porIdParaNota(comando.comprobanteOrigenId);
    if (!origen) throw new ComprobanteNoEncontradoError();
    exigirOrigenDeNota(origen);
    formaDeNota(tipo, comando.tipoNota);
    const emisor = await this.emisorHabilitado(origen.datos.empresaId);
    await this.validarTipoNota(tipo, comando.tipoNota);
    const lineas = solicitud.lineas === null ? null : await lineasConGrupo(catalogos, solicitud.lineas);
    const serie = await this.serieDeNota(tipo, origen, comando.serie);
    const { tenantId, actorId } = contexto.current();
    const ahora = reloj.now();

    const preparada = prepararNota(
      {
        id: ids.next(),
        tenantId,
        emisorId: emisor.id,
        tipo,
        serie,
        fechaEmision: fechaCalendarioDe(ahora),
        tipoNota: comando.tipoNota,
        motivo: solicitud.motivo,
        lineas,
        moneda: comando.moneda ?? null,
        tipoCambio: solicitud.tipoCambio,
        origen: comando.origen ?? null,
        claveIdempotencia: comando.claveIdempotencia,
        huellaSolicitud: solicitud.huella,
        creadoPor: actorId ?? null,
        creadoEn: ahora,
      },
      origen,
      await comprobantes.notasDe(origen.id),
    );

    const { numero } = await correlativo.siguiente({ empresaId: origen.datos.empresaId, tipo, serie });
    const nota = Comprobante.emitirNota(preparada, Number(numero));
    await comprobantes.guardar(nota);
    for (const evento of nota.extraerEventos()) await publicador.publish(evento);
    const emitida = comprobanteEmitidoDe(nota, false);
    await this.auditar(tipo, nota, emitida);
    return emitida;
  }

  /** TR-RNF-013: con el origen y el motivo. */
  private async auditar(tipo: TipoNotaComprobante, nota: Comprobante, emitida: ComprobanteEmitido): Promise<void> {
    const { referencia } = nota.datos;
    await this.dependencias.auditoria.registrar({
      accion: ACCIONES_NOTA[tipo],
      entidadTipo: ENTIDAD_COMPROBANTE,
      entidadId: nota.id,
      despues: {
        ...emitida,
        comprobanteOrigenId: referencia?.comprobanteOrigenId,
        numeroOrigen: referencia && formatearNumero(referencia.serieOrigen, referencia.numeroOrigen),
        tipoNota: referencia?.tipoNota,
        motivo: referencia?.motivo,
      },
    });
  }

  private async emisorHabilitado(empresaId: string): Promise<Emisor> {
    const emisor = await this.dependencias.emisores.porEmpresa(empresaId);
    if (!emisor) throw new EmisorNoEncontradoError();
    emisor.exigirHabilitadoParaEmitir(this.dependencias.entorno);
    return emisor;
  }

  private async validarTipoNota(tipo: TipoNotaComprobante, tipoNota: string): Promise<void> {
    if (await this.dependencias.catalogos.existeTipoNota(CATALOGO_TIPO_NOTA[tipo], tipoNota)) return;
    throw new CodigoSunatInvalidoError(CAMPO_TIPO_NOTA, tipoNota);
  }

  /** TR-RN-017: entre las series activas de la nota en la sucursal del origen, las que empiezan con la letra del origen. */
  private async serieDeNota(tipo: TipoNotaComprobante, origen: Comprobante, serieEnviada: string | undefined): Promise<string> {
    const letra = letraDeSerie(origen.datos.serie);
    const activas = (await this.dependencias.series.deSucursal(origen.datos.sucursalId, tipo)).filter((serie) => serie.startsWith(letra));
    if (serieEnviada !== undefined) {
      if (!activas.includes(serieEnviada)) {
        throw new SerieNoCorrespondeError(`La serie ${serieEnviada} no está activa para la ${NOMBRE_NOTA[tipo]} ${letra}### en la sucursal`);
      }
      return serieEnviada;
    }
    const [unica, ...otras] = activas;
    if (unica === undefined) throw new SerieNotaNoConfiguradaError(NOMBRE_NOTA[tipo], letra);
    if (otras.length > 0) throw new SerieAmbiguaError();
    return unica;
  }
}
