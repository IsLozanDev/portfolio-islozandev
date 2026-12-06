import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { In, type EntityManager } from 'typeorm';
import type { FiltroIncidentes, ListadoIncidentes, RepositorioIncidentes } from '../../application/ports/repositorio-incidentes.port.js';
import { ConflictoVersionIncidenteError } from '../../domain/incidente/errores-incidente.js';
import type { EstadoIncidente, OrigenIncidente, UmbralAlerta } from '../../domain/incidente/estados-incidente.js';
import { Incidente } from '../../domain/incidente/incidente.js';
import {
  AlertaIncidenteEntidad,
  IncidenteEntidad,
  IncidenteTenantEntidad,
  type FilaAlertaIncidente,
  type FilaIncidente,
  type FilaIncidenteTenant,
} from './entidades-incidente.js';

/** Tablas de incidentes sobre el EntityManager de la transacción activa; la RLS las limita al tenant del contexto. */
export class RepositorioIncidentesTypeOrm implements RepositorioIncidentes {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async porId(id: string): Promise<Incidente | null> {
    const fila = await this.manager.getRepository(IncidenteEntidad).findOneBy({ id, tenantId: this.tenantId });
    return fila ? (await this.conRelaciones([fila]))[0] : null;
  }

  async porEventoOrigen(eventoOrigenId: string): Promise<Incidente | null> {
    const fila = await this.manager.getRepository(IncidenteEntidad).findOneBy({ eventoOrigenId, tenantId: this.tenantId });
    return fila ? (await this.conRelaciones([fila]))[0] : null;
  }

  async listar({ estado, pagina, tamano }: FiltroIncidentes): Promise<ListadoIncidentes> {
    const [filas, total] = await this.manager.getRepository(IncidenteEntidad).findAndCount({
      where: { tenantId: this.tenantId, ...(estado ? { estado } : {}) },
      order: { creadoEn: 'DESC', codigo: 'DESC' },
      skip: (pagina - 1) * tamano,
      take: tamano,
    });
    return { items: await this.conRelaciones(filas), total };
  }

  async agregar(incidente: Incidente): Promise<void> {
    await this.manager.getRepository(IncidenteEntidad).insert(filaDe(incidente));
    const afectados = incidente.datos.tenantsAfectados.map((tenantAfectadoId) => ({ incidenteId: incidente.id, tenantAfectadoId, tenantId: this.tenantId }));
    await this.manager.getRepository(IncidenteTenantEntidad).insert(afectados);
    await this.insertarAlertas(incidente);
  }

  async actualizar(incidente: Incidente, versionLeida: number): Promise<void> {
    const resultado = await this.manager
      .getRepository(IncidenteEntidad)
      .update({ id: incidente.id, tenantId: this.tenantId, version: versionLeida }, camposCambiables(incidente));
    if (resultado.affected !== 1) throw new ConflictoVersionIncidenteError();
    await this.insertarAlertas(incidente);
  }

  /** Las ya guardadas se ignoran: solo entra la nueva. La versión ya garantizó que nadie más la emitió. */
  private async insertarAlertas(incidente: Incidente): Promise<void> {
    if (incidente.datos.alertas.length === 0) return;
    const alertas = incidente.datos.alertas.map(({ umbralHoras, emitidaEn }) => ({ incidenteId: incidente.id, umbralHoras, emitidaEn, tenantId: this.tenantId }));
    await this.manager.createQueryBuilder().insert().into(AlertaIncidenteEntidad).values(alertas).orIgnore().execute();
  }

  private async conRelaciones(filas: FilaIncidente[]): Promise<Incidente[]> {
    if (filas.length === 0) return [];
    const ids = filas.map((fila) => fila.id);
    const afectados = await this.manager.getRepository(IncidenteTenantEntidad).findBy({ incidenteId: In(ids) });
    const alertas = await this.manager.getRepository(AlertaIncidenteEntidad).find({ where: { incidenteId: In(ids) }, order: { umbralHoras: 'ASC' } });
    return filas.map((fila) => incidenteDesdeFila(fila, afectados, alertas));
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}

type CamposCambiables = Omit<FilaIncidente, 'id' | 'tenantId' | 'codigo' | 'origen' | 'eventoOrigenId' | 'creadoEn' | 'registradoPor' | 'venceEn'>;

/** Lo que una transición puede cambiar; identidad, origen y autoría quedan como se registraron. */
function camposCambiables(incidente: Incidente): CamposCambiables {
  const datos = incidente.datos;
  return {
    fechaConocimiento: datos.fechaConocimiento,
    descripcion: datos.descripcion,
    categoriasDatos: datos.categoriasDatos,
    titularesEstimados: datos.titularesEstimados,
    medidas: datos.medidas,
    estado: datos.estado,
    notificadoAnpdEn: datos.notificadoAnpdEn,
    justificacionTardia: datos.justificacionTardia,
    motivoDescarte: datos.motivoDescarte,
    modificadoEn: datos.modificadoEn,
    version: incidente.version,
  };
}

function filaDe(incidente: Incidente): FilaIncidente {
  const datos = incidente.datos;
  return {
    ...camposCambiables(incidente),
    id: incidente.id,
    tenantId: datos.tenantId,
    codigo: datos.codigo,
    origen: datos.origen,
    eventoOrigenId: datos.eventoOrigenId,
    creadoEn: datos.creadoEn,
    registradoPor: datos.registradoPor,
  };
}

/** Los CHECK de aud.incidente garantizan el estado, el origen y los umbrales. */
function incidenteDesdeFila(fila: FilaIncidente, afectados: FilaIncidenteTenant[], alertas: FilaAlertaIncidente[]): Incidente {
  const { id, version } = fila;
  return Incidente.reconstituir(id, version, {
    tenantId: fila.tenantId,
    codigo: fila.codigo,
    eventoOrigenId: fila.eventoOrigenId,
    fechaConocimiento: fila.fechaConocimiento,
    descripcion: fila.descripcion,
    categoriasDatos: fila.categoriasDatos,
    titularesEstimados: fila.titularesEstimados,
    medidas: fila.medidas,
    notificadoAnpdEn: fila.notificadoAnpdEn,
    justificacionTardia: fila.justificacionTardia,
    motivoDescarte: fila.motivoDescarte,
    registradoPor: fila.registradoPor,
    creadoEn: fila.creadoEn,
    modificadoEn: fila.modificadoEn,
    estado: fila.estado as EstadoIncidente,
    origen: fila.origen as OrigenIncidente,
    tenantsAfectados: afectados.filter((afectado) => afectado.incidenteId === id).map((afectado) => afectado.tenantAfectadoId),
    alertas: alertas
      .filter((alerta) => alerta.incidenteId === id)
      .map((alerta) => ({ umbralHoras: Number(alerta.umbralHoras) as UmbralAlerta, emitidaEn: alerta.emitidaEn })),
  });
}
