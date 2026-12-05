import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, EventPublisher, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { ComunicacionBaja } from '../domain/baja/comunicacion-baja.js';
import { SolicitudBaja, viaDeBaja } from '../domain/baja/solicitud-baja.js';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import { BajaEnCursoError, ComprobanteNoEncontradoError } from '../domain/errores.js';
import { fechaEnLima } from '../domain/resumen/hora-resumen.js';
import { ENTIDAD_COMPROBANTE } from './emitir-comprobante-auditado.js';
import type { BajaSolicitada, SolicitarBajaComando } from './ports/comprobante.port.js';
import type { PlazoBaja } from './ports/plazo-baja.js';
import type { RepositorioBajas } from './ports/repositorio-bajas.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import type { RepositorioResumenes } from './ports/repositorio-resumenes.js';

export const ACCION_BAJA_COMPROBANTE = 'fe.comprobante.baja';
const ESTADO_NOTA_RECHAZADA = 'RECHAZADO';

export interface DependenciasSolicitarBaja {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  publicador: EventPublisher;
  auditoria: AuditoriaPort;
  plazo: PlazoBaja;
  comprobantes: Pick<RepositorioComprobantes, 'porIdParaNota' | 'notasDe'>;
  bajas: Pick<RepositorioBajas, 'solicitudVivaDe' | 'insertarSolicitud' | 'siguienteCorrelativo' | 'insertarComunicacion'>;
  resumenes: Pick<RepositorioResumenes, 'bloquearEmisor'>;
}

export function bajaSolicitadaDe(solicitud: SolicitudBaja): BajaSolicitada {
  const { id, comprobanteId, via, estado, motivo, comunicacionBajaId, solicitadoEn } = solicitud.datos;
  return { solicitudId: id, comprobanteId, via, estado, motivo, comunicacionBajaId, solicitadaEn: solicitadoEn };
}

/**
 * TR-RF-058: la baja de un comprobante aceptado, dentro del plazo, sin notas vivas (TR-RN-022) ni otra baja en curso.
 * Factura y sus notas: una comunicación RA con su correlativo (fila del emisor bloqueada), que el worker envía al
 * recibir `fe.baja.solicitada`. Boleta y sus notas: la solicitud espera el siguiente resumen (ítem ANULAR). Se une a
 * la transacción del llamador (o abre una) y audita `fe.comprobante.baja` con el motivo.
 */
export class SolicitarBaja {
  constructor(private readonly dependencias: DependenciasSolicitarBaja) {}

  ejecutar(comando: SolicitarBajaComando): Promise<BajaSolicitada> {
    return this.dependencias.unidadDeTrabajo.run(() => this.solicitar(comando));
  }

  private async solicitar({ comprobanteId, motivo }: SolicitarBajaComando): Promise<BajaSolicitada> {
    const { comprobantes, bajas, plazo, reloj, ids, contexto, publicador } = this.dependencias;
    const comprobante = await comprobantes.porIdParaNota(comprobanteId);
    if (!comprobante) throw new ComprobanteNoEncontradoError();
    if (await bajas.solicitudVivaDe(comprobanteId)) throw new BajaEnCursoError();
    const ahora = reloj.now();
    const hoy = fechaEnLima(ahora);
    const esPorComunicacion = viaDeBaja(comprobante.datos.serie) === 'BAJA';
    const solicitud = SolicitudBaja.solicitar({
      id: ids.next(),
      comprobante,
      motivo,
      plazoDias: await plazo.dias(comprobante.datos.empresaId),
      hoy,
      tieneNotasVivas: await this.tieneNotasVivas(comprobanteId),
      comunicacionBajaId: esPorComunicacion ? ids.next() : null,
      solicitadoPor: contexto.current().actorId ?? null,
      ahora,
    });
    if (esPorComunicacion) await this.crearComunicacion(comprobante, solicitud, hoy, ahora);
    await bajas.insertarSolicitud(solicitud);
    for (const evento of solicitud.extraerEventos()) await publicador.publish(evento);
    const solicitada = bajaSolicitadaDe(solicitud);
    await this.auditar(solicitada);
    return solicitada;
  }

  /** Cualquier nota que no esté RECHAZADA impide la baja: se usa una nota de crédito (TR-RN-022). */
  private async tieneNotasVivas(comprobanteId: string): Promise<boolean> {
    const notas = await this.dependencias.comprobantes.notasDe(comprobanteId);
    return notas.some((nota) => nota.estado !== ESTADO_NOTA_RECHAZADA);
  }

  private async crearComunicacion(comprobante: Comprobante, solicitud: SolicitudBaja, hoy: string, ahora: Date): Promise<void> {
    const { bajas, resumenes } = this.dependencias;
    const { tenantId, empresaId, emisorId, fechaEmision } = comprobante.datos;
    const id = solicitud.datos.comunicacionBajaId;
    if (id === null) throw new Error('La baja por comunicación lleva el id de su RA');
    await resumenes.bloquearEmisor(emisorId);
    const correlativo = await bajas.siguienteCorrelativo(emisorId, hoy);
    await bajas.insertarComunicacion(ComunicacionBaja.crear({ id, tenantId, empresaId, emisorId, fechaEmision, fechaGeneracion: hoy, correlativo }, ahora));
  }

  /** TR-RNF-013: con el motivo. */
  private async auditar(solicitada: BajaSolicitada): Promise<void> {
    await this.dependencias.auditoria.registrar({
      accion: ACCION_BAJA_COMPROBANTE,
      entidadTipo: ENTIDAD_COMPROBANTE,
      entidadId: solicitada.comprobanteId,
      despues: solicitada,
    });
  }
}
