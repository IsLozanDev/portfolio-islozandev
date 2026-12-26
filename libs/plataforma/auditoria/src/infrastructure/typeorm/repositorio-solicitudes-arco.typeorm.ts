import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { In, Not, QueryFailedError, type EntityManager, type SelectQueryBuilder } from 'typeorm';
import type { FiltroSolicitudesArco, ListadoSolicitudesArco, RepositorioSolicitudesArco } from '../../application/ports/solicitudes-arco.port.js';
import type { ConteoMensualArco } from '../../domain/arco/cumplimiento-arco.js';
import type { DecisionArco } from '../../domain/arco/decision-arco.js';
import { ESTADOS_ARCO_ABIERTOS, type CanalArco, type DerechoArco, type EstadoArco, type TipoDocumentoTitular, type UmbralAlertaArco } from '../../domain/arco/derechos-arco.js';
import { ConflictoVersionArcoError, SolicitudArcoDistintaError } from '../../domain/arco/errores-arco.js';
import { SolicitudArco, type AtencionArco, type DecisionTomada, type ProrrogaArco } from '../../domain/arco/solicitud-arco.js';
import { AlertaArcoEntidad, SolicitudArcoEntidad, type FilaAlertaArco, type FilaSolicitudArco } from './entidades-arco.js';

const VIOLACION_UNICA = '23505';
const PK_SOLICITUD = 'solicitud_arco_pkey';
const ALIAS = 'solicitud';
/** Abierta y con el último día del plazo antes de hoy. */
const CONDICION_VENCIDA = `${ALIAS}.estado IN (:...abiertos) AND ${ALIAS}.venceEn < :hoy`;
/** Cumplimiento (TR-RNF-116): la fecha de respuesta contra el vencimiento, y las abiertas contra hoy. */
const RESPONDIDA_EN_PLAZO = `${ALIAS}.respondidaEn <= ${ALIAS}.venceEn`;
const RESPONDIDA_FUERA_DE_PLAZO = `${ALIAS}.respondidaEn > ${ALIAS}.venceEn`;
const ABIERTA_EN_CURSO = `${ALIAS}.estado IN (:...abiertos) AND ${ALIAS}.venceEn >= :hoy`;
const MES_DE_RECEPCION = `EXTRACT(MONTH FROM ${ALIAS}.recibidaEn)`;
const contarSi = (condicion: string) => `COUNT(*) FILTER (WHERE ${condicion})`;

/** Los conteos llegan como texto (bigint y numeric). */
interface FilaCumplimiento {
  mes: string;
  total: string;
  enPlazo: string;
  fueraDePlazo: string;
  enCurso: string;
}

/** Las abiertas, de la que vence antes a la que vence después; las demás vistas, de la más reciente a la más antigua. */
function ordenada(consulta: SelectQueryBuilder<FilaSolicitudArco>, { abiertas }: FiltroSolicitudesArco): SelectQueryBuilder<FilaSolicitudArco> {
  if (abiertas) return consulta.orderBy(`${ALIAS}.venceEn`, 'ASC').addOrderBy(`${ALIAS}.numero`, 'ASC');
  return consulta.orderBy(`${ALIAS}.creadoEn`, 'DESC').addOrderBy(`${ALIAS}.numero`, 'DESC');
}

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
    const [filas, total] = await ordenada(this.consultaFiltrada(filtro, hoy), filtro)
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
    const resultado = await this.manager
      .getRepository(SolicitudArcoEntidad)
      .update({ id: solicitud.id, tenantId: this.tenantId, version: versionLeida }, columnasMutables(solicitud));
    if (resultado.affected !== 1) throw new ConflictoVersionArcoError();
    await this.borrarAlertasOlvidadas(solicitud);
    await this.insertarAlertas(solicitud);
  }

  async cumplimientoPorMes(anio: number, hoy: string): Promise<ConteoMensualArco[]> {
    const filas = await this.manager
      .getRepository(SolicitudArcoEntidad)
      .createQueryBuilder(ALIAS)
      .select(MES_DE_RECEPCION, 'mes')
      .addSelect('COUNT(*)', 'total')
      .addSelect(contarSi(RESPONDIDA_EN_PLAZO), 'enPlazo')
      .addSelect(contarSi(`${RESPONDIDA_FUERA_DE_PLAZO} OR (${CONDICION_VENCIDA})`), 'fueraDePlazo')
      .addSelect(contarSi(ABIERTA_EN_CURSO), 'enCurso')
      .where(`${ALIAS}.tenantId = :tenantId`, { tenantId: this.tenantId })
      .andWhere(`${ALIAS}.recibidaEn BETWEEN :inicio AND :fin`, { inicio: `${anio}-01-01`, fin: `${anio}-12-31` })
      .setParameters({ abiertos: [...ESTADOS_ARCO_ABIERTOS], hoy })
      .groupBy(MES_DE_RECEPCION)
      .orderBy(MES_DE_RECEPCION, 'ASC')
      .getRawMany<FilaCumplimiento>();
    return filas.map((fila) => ({
      mes: Number(fila.mes),
      total: Number(fila.total),
      enPlazo: Number(fila.enPlazo),
      fueraDePlazo: Number(fila.fueraDePlazo),
      enCurso: Number(fila.enCurso),
    }));
  }

  private consultaFiltrada({ estado, derecho, vencidas, abiertas }: FiltroSolicitudesArco, hoy: string): SelectQueryBuilder<FilaSolicitudArco> {
    const consulta = this.manager
      .getRepository(SolicitudArcoEntidad)
      .createQueryBuilder(ALIAS)
      .where(`${ALIAS}.tenantId = :tenantId`, { tenantId: this.tenantId });
    if (estado) consulta.andWhere(`${ALIAS}.estado = :estado`, { estado });
    if (derecho) consulta.andWhere(`${ALIAS}.derecho = :derecho`, { derecho });
    if (abiertas !== undefined) consulta.andWhere(`${ALIAS}.estado ${abiertas ? 'IN' : 'NOT IN'} (:...abiertos)`, { abiertos: [...ESTADOS_ARCO_ABIERTOS] });
    if (vencidas === undefined) return consulta;
    const condicion = vencidas ? `(${CONDICION_VENCIDA})` : `NOT (${CONDICION_VENCIDA})`;
    return consulta.andWhere(condicion, { abiertos: [...ESTADOS_ARCO_ABIERTOS], hoy });
  }

  /** La prórroga olvida las alertas emitidas para que vuelvan a salir sobre el tramo nuevo: se borran sus marcas. */
  private async borrarAlertasOlvidadas(solicitud: SolicitudArco): Promise<void> {
    const vigentes = solicitud.datos.alertas.map((alerta) => alerta.umbral);
    await this.manager
      .getRepository(AlertaArcoEntidad)
      .delete({ solicitudId: solicitud.id, tenantId: this.tenantId, ...(vigentes.length > 0 && { umbral: Not(In(vigentes)) }) });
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

/** Lo que cambia después del registro: estado, plazo (por la prórroga) y lo que deja la atención. */
function columnasMutables(solicitud: SolicitudArco): Partial<FilaSolicitudArco> {
  const { estado, plazo, modificadoEn, atencion } = solicitud.datos;
  return {
    estado,
    venceEn: plazo.venceEn,
    alerta50En: plazo.alerta50En,
    alerta80En: plazo.alerta80En,
    modificadoEn,
    version: solicitud.version,
    ...columnasDeAtencion(atencion),
  };
}

function columnasDeAtencion({ iniciadaEn, decision, ejecutadaEn, prorroga, respondidaEn, compiladoArchivoId }: AtencionArco) {
  return {
    atencionIniciadaEn: iniciadaEn,
    decision: decision?.decision ?? null,
    fundamento: decision?.fundamento ?? null,
    decididaEn: decision?.decididaEn ?? null,
    decididaPor: decision?.decididaPor ?? null,
    ejecutadaEn,
    prorrogada: prorroga !== null,
    prorrogaJustificacion: prorroga?.justificacion ?? null,
    prorrogadaEn: prorroga?.prorrogadaEn ?? null,
    venceOriginalEn: prorroga?.venceOriginalEn ?? null,
    respondidaEn,
    compiladoArchivoId,
  };
}

function filaDe(solicitud: SolicitudArco): FilaSolicitudArco {
  const { titular, plazo, atencion, ...datos } = solicitud.datos;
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
    ...columnasDeAtencion(atencion),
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
    atencion: atencionDesdeFila(fila),
  });
}

function atencionDesdeFila(fila: FilaSolicitudArco): AtencionArco {
  return {
    iniciadaEn: fila.atencionIniciadaEn,
    decision: decisionDesdeFila(fila),
    ejecutadaEn: fila.ejecutadaEn,
    prorroga: prorrogaDesdeFila(fila),
    respondidaEn: fila.respondidaEn,
    compiladoArchivoId: fila.compiladoArchivoId,
  };
}

/** Los CHECK de 02s garantizan que decisión y fundamento van juntos, y que la prórroga trae justificación y vencimiento original. */
function decisionDesdeFila({ decision, fundamento, decididaEn, decididaPor }: FilaSolicitudArco): DecisionTomada | null {
  if (decision === null || fundamento === null || decididaEn === null) return null;
  return { decision: decision as DecisionArco, fundamento, decididaEn, decididaPor };
}

function prorrogaDesdeFila({ prorrogada, prorrogaJustificacion, prorrogadaEn, venceOriginalEn }: FilaSolicitudArco): ProrrogaArco | null {
  if (!prorrogada || prorrogaJustificacion === null || prorrogadaEn === null || venceOriginalEn === null) return null;
  return { justificacion: prorrogaJustificacion, prorrogadaEn, venceOriginalEn };
}
