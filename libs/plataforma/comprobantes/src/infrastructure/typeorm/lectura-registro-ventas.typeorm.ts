import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { SelectQueryBuilder } from 'typeorm';
import type { ConsultaRegistroVentas, ConteoRegistroVentas, LecturaRegistroVentas } from '../../application/ports/lectura-registro-ventas.js';
import type { CodigoTipoComprobante, EstadoComprobante, Moneda } from '../../domain/comprobante/tipo-comprobante.js';
import { ESTADOS_INCLUIDOS, ESTADOS_PENDIENTES } from '../../domain/registro-ventas/estados-registro.js';
import type { ComprobanteDelRegistro } from '../../domain/registro-ventas/fila-registro-ventas.js';
import { ComprobanteEntidad, type FilaComprobante } from './entidades-comprobante.js';

/** Lote del recorrido: memoria acotada sin offset. */
const TAMANO_LOTE = 1_000;

/** Expresión del SELECT y el alias con que vuelve. */
type Columna = readonly [string, string];

/** Lo que devuelve el SELECT: número y fechas ya convertidos, el adquirente, los montos y el origen planos. */
interface FilaRegistro {
  id: string;
  tipo: CodigoTipoComprobante;
  serie: string;
  numero: number;
  fechaEmision: string;
  estado: EstadoComprobante;
  moneda: Moneda;
  tipoCambio: string | null;
  adquirenteTipoDoc: string;
  adquirenteNumero: string;
  adquirenteNombre: string;
  totalGravado: string;
  totalExonerado: string;
  totalInafecto: string;
  igv: string;
  total: string;
  origenTipo: CodigoTipoComprobante | null;
  origenSerie: string | null;
  origenNumero: number | null;
  origenFechaEmision: string | null;
}

/** La clave del orden (fecha, tipo, serie, número): única por empresa (uq_comprobante_numero). */
interface CursorRegistro {
  fechaEmision: string;
  tipo: string;
  serie: string;
  numero: number;
}

interface CantidadPorEstado {
  estado: EstadoComprobante;
  cantidad: number;
}

const COLUMNAS: readonly Columna[] = [
  ['comprobante.id', 'id'],
  ['comprobante.tipo', 'tipo'],
  ['comprobante.serie', 'serie'],
  ['CAST(comprobante.numero AS integer)', 'numero'],
  ['CAST(comprobante.fechaEmision AS text)', 'fechaEmision'],
  ['comprobante.estado', 'estado'],
  ['comprobante.moneda', 'moneda'],
  ['comprobante.tipoCambio', 'tipoCambio'],
  ['comprobante.adquirenteTipoDoc', 'adquirenteTipoDoc'],
  ['comprobante.adquirenteNumero', 'adquirenteNumero'],
  ['comprobante.adquirenteNombre', 'adquirenteNombre'],
  ['comprobante.totalGravado', 'totalGravado'],
  ['comprobante.totalExonerado', 'totalExonerado'],
  ['comprobante.totalInafecto', 'totalInafecto'],
  ['comprobante.igv', 'igv'],
  ['comprobante.total', 'total'],
  ['origen.tipo', 'origenTipo'],
  ['origen.serie', 'origenSerie'],
  ['CAST(origen.numero AS integer)', 'origenNumero'],
  ['CAST(origen.fechaEmision AS text)', 'origenFechaEmision'],
];

/** Keyset: las filas que siguen al cursor en el orden (fecha, tipo, serie, número). */
const DESPUES_DEL_CURSOR =
  '(comprobante.fechaEmision, comprobante.tipo, comprobante.serie, comprobante.numero) > ' +
  '(CAST(:fechaCursor AS date), CAST(:tipoCursor AS char(2)), CAST(:serieCursor AS char(4)), CAST(:numeroCursor AS bigint))';

/**
 * El registro de ventas sobre fe.comprobante del tenant del contexto (spec 119), con QueryBuilder sobre la transacción
 * activa. Filtra por tenant además de la RLS (regla 3). El comprobante origen de una nota entra con LEFT JOIN.
 */
export class LecturaRegistroVentasTypeOrm implements LecturaRegistroVentas {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async contar(consulta: ConsultaRegistroVentas): Promise<ConteoRegistroVentas> {
    const cantidades = await this.delPeriodo(consulta, [...ESTADOS_INCLUIDOS, ...ESTADOS_PENDIENTES])
      .select('comprobante.estado', 'estado')
      .addSelect('CAST(COUNT(*) AS integer)', 'cantidad')
      .groupBy('comprobante.estado')
      .getRawMany<CantidadPorEstado>();
    const sumaDe = (estados: readonly EstadoComprobante[]) =>
      cantidades.filter((fila) => estados.includes(fila.estado)).reduce((suma, fila) => suma + fila.cantidad, 0);
    return { incluidos: sumaDe(ESTADOS_INCLUIDOS), pendientes: sumaDe(ESTADOS_PENDIENTES) };
  }

  async recorrer(consulta: ConsultaRegistroVentas, alLote: (comprobantes: ComprobanteDelRegistro[]) => Promise<void>): Promise<void> {
    let cursor: CursorRegistro | null = null;
    for (;;) {
      const filas = await this.lote(consulta, cursor);
      if (filas.length === 0) return;
      await alLote(filas.map(comprobanteDe));
      if (filas.length < TAMANO_LOTE) return;
      const { fechaEmision, tipo, serie, numero } = filas[filas.length - 1];
      cursor = { fechaEmision, tipo, serie, numero };
    }
  }

  private lote(consulta: ConsultaRegistroVentas, cursor: CursorRegistro | null): Promise<FilaRegistro[]> {
    const base = this.delPeriodo(consulta, ESTADOS_INCLUIDOS).leftJoin(
      ComprobanteEntidad.options.name,
      'origen',
      'origen.id = comprobante.comprobanteOrigenId AND origen.tenantId = comprobante.tenantId',
    );
    const [[primera, aliasPrimera], ...resto] = COLUMNAS;
    const conColumnas = base.select(primera, aliasPrimera);
    for (const [expresion, alias] of resto) conColumnas.addSelect(expresion, alias);
    if (cursor) {
      conColumnas.andWhere(DESPUES_DEL_CURSOR, {
        fechaCursor: cursor.fechaEmision,
        tipoCursor: cursor.tipo,
        serieCursor: cursor.serie,
        numeroCursor: cursor.numero,
      });
    }
    return conColumnas
      .orderBy('comprobante.fechaEmision', 'ASC')
      .addOrderBy('comprobante.tipo', 'ASC')
      .addOrderBy('comprobante.serie', 'ASC')
      .addOrderBy('comprobante.numero', 'ASC')
      .limit(TAMANO_LOTE)
      .getRawMany<FilaRegistro>();
  }

  private delPeriodo({ empresaId, periodo }: ConsultaRegistroVentas, estados: readonly EstadoComprobante[]): SelectQueryBuilder<FilaComprobante> {
    return this.unidadDeTrabajo.manager
      .getRepository(ComprobanteEntidad)
      .createQueryBuilder('comprobante')
      .where('comprobante.tenantId = :tenantId', { tenantId: this.contexto.current().tenantId })
      .andWhere('comprobante.empresaId = :empresaId', { empresaId })
      .andWhere('comprobante.fechaEmision >= :primerDia', { primerDia: periodo.primerDia })
      .andWhere('comprobante.fechaEmision <= :ultimoDia', { ultimoDia: periodo.ultimoDia })
      .andWhere('comprobante.estado IN (:...estados)', { estados });
  }
}

function origenDe(fila: FilaRegistro): ComprobanteDelRegistro['origen'] {
  const { origenTipo, origenSerie, origenNumero, origenFechaEmision } = fila;
  if (origenTipo === null || origenSerie === null || origenNumero === null || origenFechaEmision === null) return null;
  return { tipo: origenTipo, serie: origenSerie, numero: origenNumero, fechaEmision: origenFechaEmision };
}

function comprobanteDe(fila: FilaRegistro): ComprobanteDelRegistro {
  return {
    id: fila.id,
    tipo: fila.tipo,
    serie: fila.serie,
    numero: fila.numero,
    fechaEmision: fila.fechaEmision,
    estado: fila.estado,
    moneda: fila.moneda,
    tipoCambio: fila.tipoCambio,
    adquirente: { tipoDocumento: fila.adquirenteTipoDoc, numero: fila.adquirenteNumero, nombre: fila.adquirenteNombre },
    totales: { gravado: fila.totalGravado, exonerado: fila.totalExonerado, inafecto: fila.totalInafecto, igv: fila.igv, total: fila.total },
    origen: origenDe(fila),
  };
}
