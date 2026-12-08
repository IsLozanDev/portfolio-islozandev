import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { In, QueryFailedError, type EntityManager, type SelectQueryBuilder } from 'typeorm';
import type { FiltroSolicitudesArco, ListadoSolicitudesArco, RepositorioSolicitudesArco } from '../../application/ports/solicitudes-arco.port.js';
import { ESTADOS_ARCO_ABIERTOS, type CanalArco, type DerechoArco, type EstadoArco, type TipoDocumentoTitular, type UmbralAlertaArco } from '../../domain/arco/derechos-arco.js';
import { ConflictoVersionArcoError, SolicitudArcoDistintaError } from '../../domain/arco/errores-arco.js';
import { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import { AlertaArcoEntidad, SolicitudArcoEntidad, type FilaAlertaArco, type FilaSolicitudArco } from './entidades-arco.js';

const VIOLACION_UNICA = '23505';
const PK_SOLICITUD = 'solicitud_arco_pkey';
const ALIAS = 'solicitud';
/** Abierta y con el último día del plazo antes de hoy. */
const CONDICION_VENCIDA = `${ALIAS}.estado IN (:...abiertos) AND ${ALIAS}.venceEn < :hoy`;

/** Tablas de solicitudes ARCO sobre el EntityManager de la transacción activa; la RLS las limita al tenant del contexto. */
export class RepositorioSolicitudesArcoTypeOrm implements RepositorioSolicitudesArco {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async porId(id: string): Promise<SolicitudArco | null> {
    const fila = await this.manager.getRepository(SolicitudArcoEntidad).findOneBy({ id, tenantId: this.tenantId });
    return fila ? (await this.conAlertas([fila]))[0] : null;
  }

  async listar(filtro: FiltroSolicitudesArco, hoy: string): Promise<ListadoSolicitudesArco> {
    const [filas, total] = await this.consultaFiltrada(filtro, hoy)
      .orderBy(`${ALIAS}.creadoEn`, 'DESC')
      .addOrderBy(`${ALIAS}.numero`, 'DESC')
      .skip((filtro.pagina - 1) * filtro.tamano)
      .take(filtro.tamano)
      .getManyAndCount();
    return { items: await this.conAlertas(filas), total };
  }

  async agregar(solicitud: SolicitudArco): Promise<void> {
    try {
      await this.manager.getRepository(SolicitudArcoEntidad).insert(filaDe(solicitud));
    } catch (error) {
      if (esIdRepetido(error)) throw new SolicitudArcoDistintaError();
      throw error;
    }
  }

  async actualizar(solicitud: SolicitudArco, versionLeida: number): Promise<void> {
    const datos = solicitud.datos;
    const resultado = await this.manager
      .getRepository(SolicitudArcoEntidad)
      .update({ id: solicitud.id, tenantId: this.tenantId, version: versionLeida }, { estado: datos.estado, modificadoEn: datos.modificadoEn, version: solicitud.version });
    if (resultado.affected !== 1) throw new ConflictoVersionArcoError();
    await this.insertarAlertas(solicitud);
  }

  private consultaFiltrada({ estado, derecho, vencidas }: FiltroSolicitudesArco, hoy: string): SelectQueryBuilder<FilaSolicitudArco> {
    const consulta = this.manager
      .getRepository(SolicitudArcoEntidad)
      .createQueryBuilder(ALIAS)
      .where(`${ALIAS}.tenantId = :tenantId`, { tenantId: this.tenantId });
    if (estado) consulta.andWhere(`${ALIAS}.estado = :estado`, { estado });
    if (derecho) consulta.andWhere(`${ALIAS}.derecho = :derecho`, { derecho });
    if (vencidas === undefined) return consulta;
    const condicion = vencidas ? `(${CONDICION_VENCIDA})` : `NOT (${CONDICION_VENCIDA})`;
    return consulta.andWhere(condicion, { abiertos: [...ESTADOS_ARCO_ABIERTOS], hoy });
  }

  /** Las ya guardadas se ignoran: solo entra la nueva. La versión ya garantizó que nadie más la emitió. */
  private async insertarAlertas(solicitud: SolicitudArco): Promise<void> {
    const alertas = solicitud.datos.alertas.map(({ umbral, emitidaEn }) => ({ solicitudId: solicitud.id, umbral, emitidaEn, tenantId: this.tenantId }));
    if (alertas.length === 0) return;
    await this.manager.createQueryBuilder().insert().into(AlertaArcoEntidad).values(alertas).orIgnore().execute();
  }

  private async conAlertas(filas: FilaSolicitudArco[]): Promise<SolicitudArco[]> {
    if (filas.length === 0) return [];
    const alertas = await this.manager
      .getRepository(AlertaArcoEntidad)
      .find({ where: { solicitudId: In(filas.map((fila) => fila.id)) }, order: { umbral: 'ASC' } });
    return filas.map((fila) => solicitudDesdeFila(fila, alertas));
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}

/** El id lo genera el cliente: otro registro a la vez con ese id, o el mismo id en otro tenant (que la RLS no deja ver). */
function esIdRepetido(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const errorDelDriver = error.driverError as { code?: string; constraint?: string } | undefined;
  return errorDelDriver?.code === VIOLACION_UNICA && errorDelDriver.constraint === PK_SOLICITUD;
}

function filaDe(solicitud: SolicitudArco): FilaSolicitudArco {
  const { titular, plazo, ...datos } = solicitud.datos;
  return {
    id: solicitud.id,
    tenantId: datos.tenantId,
    numero: datos.numero,
    derecho: datos.derecho,
    descripcion: datos.descripcion,
    canal: datos.canal,
    titularTipoDocumento: titular.tipoDocumento,
    titularNumeroDocumento: titular.numeroDocumento,
    titularNombre: titular.nombre,
    titularCorreo: titular.correo,
    personaTitularId: datos.personaTitularId,
    documentoArchivoId: datos.documentoArchivoId,
    estado: datos.estado,
    recibidaEn: datos.recibidaEn,
    plazoDiasHabiles: plazo.diasHabiles,
    venceEn: plazo.venceEn,
    alerta50En: plazo.alerta50En,
    alerta80En: plazo.alerta80En,
    registradaPor: datos.registradaPor,
    creadoEn: datos.creadoEn,
    modificadoEn: datos.modificadoEn,
    version: solicitud.version,
  };
}

/** Los CHECK de aud.solicitud_arco garantizan derecho, canal, estado, tipo de documento y umbrales. */
function solicitudDesdeFila(fila: FilaSolicitudArco, alertas: FilaAlertaArco[]): SolicitudArco {
  return SolicitudArco.reconstituir(fila.id, fila.version, {
    tenantId: fila.tenantId,
    numero: fila.numero,
    derecho: fila.derecho as DerechoArco,
    descripcion: fila.descripcion,
    canal: fila.canal as CanalArco,
    recibidaEn: fila.recibidaEn,
    titular: {
      tipoDocumento: fila.titularTipoDocumento as TipoDocumentoTitular,
      numeroDocumento: fila.titularNumeroDocumento,
      nombre: fila.titularNombre,
      correo: fila.titularCorreo,
    },
    personaTitularId: fila.personaTitularId,
    documentoArchivoId: fila.documentoArchivoId,
    estado: fila.estado as EstadoArco,
    plazo: { diasHabiles: Number(fila.plazoDiasHabiles), venceEn: fila.venceEn, alerta50En: fila.alerta50En, alerta80En: fila.alerta80En },
    registradaPor: fila.registradaPor,
    creadoEn: fila.creadoEn,
    modificadoEn: fila.modificadoEn,
    alertas: alertas
      .filter((alerta) => alerta.solicitudId === fila.id)
      .map((alerta) => ({ umbral: Number(alerta.umbral) as UmbralAlertaArco, emitidaEn: alerta.emitidaEn })),
  });
}
