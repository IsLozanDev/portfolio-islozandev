import { ConflictError, type TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { Not, QueryFailedError, type EntityManager } from 'typeorm';
import type { RepositorioBajas } from '../../application/ports/repositorio-bajas.js';
import type { ComunicacionBaja } from '../../domain/baja/comunicacion-baja.js';
import type { SolicitudBaja } from '../../domain/baja/solicitud-baja.js';
import type { EstadoEnvioAsincrono } from '../../domain/envio-asincrono.js';
import { BajaEnCursoError } from '../../domain/errores.js';
import { siguienteCorrelativoDe } from './bloqueo-emisor.js';
import { ComunicacionBajaEntidad, SolicitudBajaEntidad } from './entidades-resumen-baja.js';
import { cambiosDeEnvioAsincrono, comunicacionDesdeFila, filaDesdeEnvioAsincrono, solicitudDesdeFila } from './mapeo-resumen-baja.js';

const VIOLACION_UNICA = '23505';
const RESTRICCION_SOLICITUD_VIVA = 'ux_solicitud_baja_viva';
const ESTADO_RECHAZADA = 'RECHAZADA';

function esSolicitudVivaRepetida(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const { code, constraint } = (error.driverError ?? {}) as { code?: string; constraint?: string };
  return code === VIOLACION_UNICA && constraint === RESTRICCION_SOLICITUD_VIVA;
}

/** fe.solicitud_baja y fe.comunicacion_baja sobre el EntityManager de la transacción activa; filtra por tenant además de la RLS. */
export class RepositorioBajasTypeOrm implements RepositorioBajas {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async solicitudVivaDe(comprobanteId: string): Promise<SolicitudBaja | null> {
    const fila = await this.manager
      .getRepository(SolicitudBajaEntidad)
      .findOneBy({ comprobanteId, tenantId: this.tenantId, estado: Not(ESTADO_RECHAZADA) });
    return fila ? solicitudDesdeFila(fila) : null;
  }

  async ultimaSolicitudDe(comprobanteId: string): Promise<SolicitudBaja | null> {
    const fila = await this.manager
      .getRepository(SolicitudBajaEntidad)
      .findOne({ where: { comprobanteId, tenantId: this.tenantId }, order: { solicitadoEn: 'DESC' } });
    return fila ? solicitudDesdeFila(fila) : null;
  }

  async solicitudesDelResumen(resumenId: string): Promise<SolicitudBaja[]> {
    const filas = await this.manager.getRepository(SolicitudBajaEntidad).findBy({ resumenId, tenantId: this.tenantId });
    return filas.map(solicitudDesdeFila);
  }

  async solicitudDeComunicacion(comunicacionBajaId: string): Promise<SolicitudBaja | null> {
    const fila = await this.manager.getRepository(SolicitudBajaEntidad).findOneBy({ comunicacionBajaId, tenantId: this.tenantId });
    return fila ? solicitudDesdeFila(fila) : null;
  }

  async insertarSolicitud(solicitud: SolicitudBaja): Promise<void> {
    try {
      await this.manager.getRepository(SolicitudBajaEntidad).insert({ ...solicitud.datos });
    } catch (error) {
      if (esSolicitudVivaRepetida(error)) throw new BajaEnCursoError();
      throw error;
    }
  }

  async actualizarSolicitud(solicitud: SolicitudBaja, versionEsperada: number): Promise<void> {
    const { estado, resumenId, version } = solicitud.datos;
    const resultado = await this.manager
      .getRepository(SolicitudBajaEntidad)
      .update({ id: solicitud.id, tenantId: this.tenantId, version: versionEsperada }, { estado, resumenId, version });
    if (resultado.affected !== 1) throw new ConflictError('Otra operación cambió la solicitud de baja');
  }

  siguienteCorrelativo(emisorId: string, fechaGeneracion: string): Promise<number> {
    return siguienteCorrelativoDe(this.manager, ComunicacionBajaEntidad, { tenantId: this.tenantId, emisorId, fechaGeneracion });
  }

  async insertarComunicacion(comunicacion: ComunicacionBaja): Promise<void> {
    await this.manager.getRepository(ComunicacionBajaEntidad).insert(filaDesdeEnvioAsincrono(comunicacion));
  }

  async comunicacionPorId(comunicacionBajaId: string): Promise<ComunicacionBaja | null> {
    const fila = await this.manager.getRepository(ComunicacionBajaEntidad).findOneBy({ id: comunicacionBajaId, tenantId: this.tenantId });
    return fila ? comunicacionDesdeFila(fila) : null;
  }

  async idsComunicacionesEnEstado(emisorId: string, estado: EstadoEnvioAsincrono): Promise<string[]> {
    const filas = await this.manager.getRepository(ComunicacionBajaEntidad).find({
      select: { id: true },
      where: { tenantId: this.tenantId, emisorId, estado },
      order: { creadoEn: 'ASC', correlativo: 'ASC' },
    });
    return filas.map((fila) => fila.id);
  }

  async actualizarComunicacion(comunicacion: ComunicacionBaja, versionEsperada: number): Promise<void> {
    const resultado = await this.manager
      .getRepository(ComunicacionBajaEntidad)
      .update({ id: comunicacion.id, tenantId: this.tenantId, version: versionEsperada }, cambiosDeEnvioAsincrono(comunicacion));
    if (resultado.affected !== 1) throw new ConflictError('Otro barrido cambió la comunicación de baja');
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}
