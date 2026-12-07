import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { SelectQueryBuilder } from 'typeorm';
import type {
  AlcanceMonitor,
  CantidadPorEstado,
  ComprobanteMonitor,
  ComprobanteMonitorDetalle,
  FiltroMonitorResuelto,
  IntentoMonitor,
  LecturaMonitor,
} from '../../application/ports/lectura-monitor.js';
import type { LineaVista } from '../../application/vista-comprobante.js';
import type { CodigoTipoComprobante, EstadoComprobante, Moneda } from '../../domain/comprobante/tipo-comprobante.js';
import type { PaginacionMonitor } from '../../domain/monitor/filtro-monitor.js';
import { ComprobanteEntidad, EnvioEntidad, LineaComprobanteEntidad, type FilaComprobante } from './entidades-comprobante.js';
import { ReintentoEnvioEntidad } from './entidades-reintento.js';

/** Lote de la exportación: memoria acotada sin offset. */
const TAMANO_LOTE_EXPORTACION = 1_000;
const REINTENTO_PENDIENTE = 'PENDIENTE';

/** Expresión del SELECT y el alias con que vuelve. */
type Columna = readonly [string, string];

/** Lo que devuelve el SELECT de la lista: numero y la fecha ya convertidos, el adquirente plano. */
interface FilaMonitor {
  id: string;
  tipo: CodigoTipoComprobante;
  serie: string;
  numero: number;
  fechaEmision: string;
  sucursalId: string;
  adquirenteTipoDoc: string;
  adquirenteNumero: string;
  adquirenteNombre: string;
  total: string;
  moneda: Moneda;
  estado: EstadoComprobante;
  modoEnvio: string;
  codigoRespuesta: string | null;
  descripcionRespuesta: string | null;
  intentos: number;
  vencido: boolean;
}

interface FilaMonitorDetalle extends FilaMonitor {
  observaciones: string[];
  respondidoEn: Date | null;
  xmlArchivoId: string | null;
  cdrArchivoId: string | null;
  estadoReintento: string | null;
  proximoIntentoEn: Date | null;
  venceEnvioEn: Date | null;
  tasaIgv: string;
}

interface CursorExportacion {
  fechaEmision: string;
  id: string;
}

/** Las columnas sin `intentos`, que es una subconsulta sobre fe.envio. */
const COLUMNAS_LISTA: readonly Columna[] = [
  ['comprobante.id', 'id'],
  ['comprobante.tipo', 'tipo'],
  ['comprobante.serie', 'serie'],
  ['CAST(comprobante.numero AS integer)', 'numero'],
  ['CAST(comprobante.fechaEmision AS text)', 'fechaEmision'],
  ['comprobante.sucursalId', 'sucursalId'],
  ['comprobante.adquirenteTipoDoc', 'adquirenteTipoDoc'],
  ['comprobante.adquirenteNumero', 'adquirenteNumero'],
  ['comprobante.adquirenteNombre', 'adquirenteNombre'],
  ['comprobante.total', 'total'],
  ['comprobante.moneda', 'moneda'],
  ['comprobante.estado', 'estado'],
  ['comprobante.modoEnvio', 'modoEnvio'],
  ['comprobante.codigoRespuesta', 'codigoRespuesta'],
  ['comprobante.descripcionRespuesta', 'descripcionRespuesta'],
  ['COALESCE(reintento.vencido, false)', 'vencido'],
];

const COLUMNAS_DETALLE: readonly Columna[] = [
  ...COLUMNAS_LISTA,
  ['comprobante.observaciones', 'observaciones'],
  ['comprobante.respondidoEn', 'respondidoEn'],
  ['comprobante.xmlArchivoId', 'xmlArchivoId'],
  ['comprobante.cdrArchivoId', 'cdrArchivoId'],
  ['reintento.estado', 'estadoReintento'],
  ['reintento.proximoIntentoEn', 'proximoIntentoEn'],
  ['reintento.venceEnvioEn', 'venceEnvioEn'],
  ['comprobante.tasaIgv', 'tasaIgv'],
];

/**
 * El monitor sobre fe.comprobante del tenant del contexto (spec 57), con QueryBuilder sobre la transacción activa.
 * Filtra por tenant además de la RLS (regla 3). fe.reintento_envio entra con LEFT JOIN en la lista, el detalle y la
 * exportación; en los conteos, solo si se filtra por `vencido`.
 */
export class LecturaMonitorTypeOrm implements LecturaMonitor {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async listar(filtro: FiltroMonitorResuelto, paginacion: PaginacionMonitor): Promise<{ items: ComprobanteMonitor[]; total: number }> {
    const total = await this.contar(filtro);
    const filas = await ordenDeLista(this.conColumnas(this.filtrados(filtro, true), COLUMNAS_LISTA))
      .offset((paginacion.pagina - 1) * paginacion.tamano)
      .limit(paginacion.tamano)
      .getRawMany<FilaMonitor>();
    return { items: filas.map(comprobanteDe), total };
  }

  contarPorEstado(filtro: FiltroMonitorResuelto): Promise<CantidadPorEstado[]> {
    return this.filtrados({ ...filtro, estado: undefined }, false)
      .select('comprobante.estado', 'estado')
      .addSelect('CAST(COUNT(*) AS integer)', 'cantidad')
      .groupBy('comprobante.estado')
      .getRawMany<CantidadPorEstado>();
  }

  async detalle(comprobanteId: string, alcance: AlcanceMonitor): Promise<ComprobanteMonitorDetalle | null> {
    const consulta = conAlcance(conReintento(this.delTenant()), alcance).andWhere('comprobante.id = :comprobanteId', { comprobanteId });
    const fila = await this.conColumnas(consulta, COLUMNAS_DETALLE).getRawOne<FilaMonitorDetalle>();
    if (!fila) return null;
    return detalleDe(fila, await this.intentosDe(comprobanteId), await this.lineasDe(comprobanteId));
  }

  contar(filtro: FiltroMonitorResuelto): Promise<number> {
    return this.filtrados(filtro, false).getCount();
  }

  async recorrer(filtro: FiltroMonitorResuelto, alLote: (comprobantes: ComprobanteMonitor[]) => Promise<void>): Promise<void> {
    let cursor: CursorExportacion | null = null;
    for (;;) {
      const filas = await this.loteExportado(filtro, cursor);
      if (filas.length === 0) return;
      await alLote(filas.map(comprobanteDe));
      if (filas.length < TAMANO_LOTE_EXPORTACION) return;
      const ultima = filas[filas.length - 1];
      cursor = { fechaEmision: ultima.fechaEmision, id: ultima.id };
    }
  }

  private loteExportado(filtro: FiltroMonitorResuelto, cursor: CursorExportacion | null): Promise<FilaMonitor[]> {
    const consulta = this.conColumnas(this.filtrados(filtro, true), COLUMNAS_LISTA);
    if (cursor) {
      consulta.andWhere('(comprobante.fechaEmision, comprobante.id) < (CAST(:fechaCursor AS date), CAST(:idCursor AS uuid))', {
        fechaCursor: cursor.fechaEmision,
        idCursor: cursor.id,
      });
    }
    return ordenDeLista(consulta).limit(TAMANO_LOTE_EXPORTACION).getRawMany<FilaMonitor>();
  }

  private async intentosDe(comprobanteId: string): Promise<IntentoMonitor[]> {
    const envios = await this.unidadDeTrabajo.manager.getRepository(EnvioEntidad).find({
      where: { comprobanteId, tenantId: this.tenantId },
      order: { intento: 'ASC' },
    });
    return envios.map(({ intento, resultado, codigo, descripcion, enviadoEn, duracionMs }) => ({ intento, resultado, codigo, descripcion, enviadoEn, duracionMs }));
  }

  /** Solo se llama con el comprobante ya hallado dentro del alcance. */
  private async lineasDe(comprobanteId: string): Promise<LineaVista[]> {
    const filas = await this.unidadDeTrabajo.manager
      .getRepository(LineaComprobanteEntidad)
      .createQueryBuilder('linea')
      .where('linea.comprobanteId = :comprobanteId AND linea.tenantId = :tenantId', { comprobanteId, tenantId: this.tenantId })
      .orderBy('linea.orden', 'ASC')
      .getMany();
    return filas.map(({ orden, codigo, descripcion, unidad, cantidad, valorUnitario, afectacionIgv, valorVenta, igv, precioUnitario }) => ({
      orden,
      codigo,
      descripcion,
      unidad,
      cantidad,
      valorUnitario,
      afectacionIgv,
      valorVenta,
      igv,
      precioUnitario,
    }));
  }

  private filtrados(filtro: FiltroMonitorResuelto, unirReintento: boolean): SelectQueryBuilder<FilaComprobante> {
    const base = this.delTenant();
    const consulta = conAlcance(unirReintento || filtro.vencido !== undefined ? conReintento(base) : base, filtro)
      .andWhere('comprobante.fechaEmision >= :fechaDesde', { fechaDesde: filtro.fechaDesde })
      .andWhere('comprobante.fechaEmision <= :fechaHasta', { fechaHasta: filtro.fechaHasta });
    if (filtro.sucursalId) consulta.andWhere('comprobante.sucursalId = :sucursalId', { sucursalId: filtro.sucursalId });
    if (filtro.tipo) consulta.andWhere('comprobante.tipo = :tipo', { tipo: filtro.tipo });
    if (filtro.estado) consulta.andWhere('comprobante.estado = :estado', { estado: filtro.estado });
    if (filtro.vencido !== undefined) consulta.andWhere('COALESCE(reintento.vencido, false) = :vencido', { vencido: filtro.vencido });
    return consulta;
  }

  /** Reemplaza el SELECT por las columnas dadas y suma los intentos de fe.envio. */
  private conColumnas(consulta: SelectQueryBuilder<FilaComprobante>, columnas: readonly Columna[]): SelectQueryBuilder<FilaComprobante> {
    const intentos = consulta
      .subQuery()
      .select('CAST(COUNT(*) AS integer)')
      .from(EnvioEntidad, 'envio')
      .where('envio.comprobanteId = comprobante.id AND envio.tenantId = comprobante.tenantId')
      .getQuery();
    const [[primera, aliasPrimera], ...resto] = columnas;
    const conTodas = resto.reduce((acumulada, [expresion, alias]) => acumulada.addSelect(expresion, alias), consulta.select(primera, aliasPrimera));
    return conTodas.addSelect(intentos, 'intentos');
  }

  private delTenant(): SelectQueryBuilder<FilaComprobante> {
    return this.unidadDeTrabajo.manager
      .getRepository(ComprobanteEntidad)
      .createQueryBuilder('comprobante')
      .where('comprobante.tenantId = :tenantId', { tenantId: this.tenantId });
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}

function conReintento(consulta: SelectQueryBuilder<FilaComprobante>): SelectQueryBuilder<FilaComprobante> {
  return consulta.leftJoin(
    ReintentoEnvioEntidad.options.name,
    'reintento',
    'reintento.comprobanteId = comprobante.id AND reintento.tenantId = comprobante.tenantId',
  );
}

/** Sin alcance TENANT solo la sucursal forzada. */
function conAlcance(consulta: SelectQueryBuilder<FilaComprobante>, alcance: AlcanceMonitor): SelectQueryBuilder<FilaComprobante> {
  if (!alcance.sucursalForzada) return consulta;
  return consulta.andWhere('comprobante.sucursalId = :sucursalForzada', { sucursalForzada: alcance.sucursalForzada });
}

/** Fecha de emisión descendente; el id (uuid v7) desempata y sostiene el keyset de la exportación. */
function ordenDeLista(consulta: SelectQueryBuilder<FilaComprobante>): SelectQueryBuilder<FilaComprobante> {
  return consulta.orderBy('comprobante.fechaEmision', 'DESC').addOrderBy('comprobante.id', 'DESC');
}

function comprobanteDe(fila: FilaMonitor): ComprobanteMonitor {
  return {
    id: fila.id,
    tipo: fila.tipo,
    serie: fila.serie,
    numero: fila.numero,
    fechaEmision: fila.fechaEmision,
    sucursalId: fila.sucursalId,
    adquirente: { tipoDocumento: fila.adquirenteTipoDoc, numero: fila.adquirenteNumero, nombre: fila.adquirenteNombre },
    total: fila.total,
    moneda: fila.moneda,
    estado: fila.estado,
    modoEnvio: fila.modoEnvio,
    codigoRespuesta: fila.codigoRespuesta,
    descripcionRespuesta: fila.descripcionRespuesta,
    intentos: fila.intentos,
    vencido: fila.vencido,
  };
}

function detalleDe(fila: FilaMonitorDetalle, intentosEnvio: IntentoMonitor[], lineas: LineaVista[]): ComprobanteMonitorDetalle {
  return {
    ...comprobanteDe(fila),
    observaciones: fila.observaciones,
    respondidoEn: fila.respondidoEn,
    xmlArchivoId: fila.xmlArchivoId,
    cdrArchivoId: fila.cdrArchivoId,
    intentosEnvio,
    proximoIntentoEn: fila.estadoReintento === REINTENTO_PENDIENTE ? fila.proximoIntentoEn : null,
    venceEnvioEn: fila.venceEnvioEn,
    lineas,
    tasaIgv: fila.tasaIgv,
  };
}
