import type { SelectQueryBuilder } from 'typeorm';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { ConsultaReporte, FilaReporte, MotorReportes, Pagina, TotalesReporte } from '../../application/ports/motor-reportes.js';
import { columnasConTotal, type TipoColumna } from '../../domain/columna-reporte.js';
import { COLUMNA_SUCURSAL, COLUMNA_TENANT } from '../../domain/estructura-vista.js';
import { LONGITUD_FECHA_ISO, type CondicionFiltro } from '../../domain/filtro-reporte.js';
import { IDENTIFICADOR } from '../../domain/lectura-json.js';

const ALIAS = 'vista';
const SIN_FILAS = '0';

type Valor = FilaReporte[string];

/**
 * Consulta la vista de la definición con QueryBuilder sobre el EntityManager de la transacción (app.tenant_id fijado,
 * la RLS de la tabla base aplica por security_invoker). Los identificadores salen de la definición validada contra
 * la vista y se citan; los valores de los filtros siempre van como parámetros.
 */
export class MotorReportesTypeOrm implements MotorReportes {
  constructor(private readonly unidadDeTrabajo: TypeOrmUnitOfWork) {}

  async contar(consulta: ConsultaReporte): Promise<number> {
    const fila = await this.consultaBase(consulta).select('COUNT(*)', 'total').getRawOne<{ total: string }>();
    return Number(fila?.total ?? SIN_FILAS);
  }

  async pagina(consulta: ConsultaReporte, { pagina, tamano }: Pagina): Promise<FilaReporte[]> {
    const { columnas, orden } = consulta.definicion;
    const consultaPagina = this.consultaBase(consulta).select([]);
    for (const columna of columnas) consultaPagina.addSelect(citada(columna.nombre), columna.nombre);
    for (const criterio of orden) consultaPagina.addOrderBy(citada(criterio.columna), criterio.direccion);
    const filas = await consultaPagina
      .offset((pagina - 1) * tamano)
      .limit(tamano)
      .getRawMany<Record<string, unknown>>();
    return filas.map((fila) => Object.fromEntries(columnas.map((columna) => [columna.nombre, valorDeCelda(columna.tipo, fila[columna.nombre])])));
  }

  async totales(consulta: ConsultaReporte): Promise<TotalesReporte> {
    const conTotal = columnasConTotal(consulta.definicion);
    if (conTotal.length === 0) return {};
    const consultaTotales = this.consultaBase(consulta).select([]);
    for (const columna of conTotal) consultaTotales.addSelect(`COALESCE(SUM(${citada(columna.nombre)}), 0)`, columna.nombre);
    const fila = await consultaTotales.getRawOne<Record<string, string | number>>();
    return Object.fromEntries(conTotal.map((columna) => [columna.nombre, String(fila?.[columna.nombre] ?? SIN_FILAS)]));
  }

  /** Siempre el tenant del contexto, además de la RLS (TR-RNF-010); la sucursal si el alcance la fija. */
  private consultaBase({ definicion, tenantId, sucursalId, condiciones }: ConsultaReporte): SelectQueryBuilder<Record<string, unknown>> {
    const consulta = this.unidadDeTrabajo.manager
      .createQueryBuilder()
      .from(definicion.vista, ALIAS)
      .where(`${citada(COLUMNA_TENANT)} = :tenantId`, { tenantId });
    if (sucursalId !== null) consulta.andWhere(`${citada(COLUMNA_SUCURSAL)} = :sucursalId`, { sucursalId });
    condiciones.forEach((condicion, indice) => agregarCondicion(consulta, condicion, indice));
    return consulta;
  }
}

function agregarCondicion(consulta: SelectQueryBuilder<Record<string, unknown>>, condicion: CondicionFiltro, indice: number): void {
  const columna = citada(condicion.columna);
  if (condicion.tipo === 'IGUAL') {
    consulta.andWhere(`${columna} = :filtro${indice}`, { [`filtro${indice}`]: condicion.valor });
    return;
  }
  consulta.andWhere(`${columna} >= :desde${indice} AND ${columna} < :hasta${indice}`, {
    [`desde${indice}`]: condicion.desde,
    [`hasta${indice}`]: condicion.hastaExclusivo,
  });
}

/** Defensa extra: la definición ya validó el nombre contra la vista. */
function citada(nombre: string): string {
  if (!IDENTIFICADOR.test(nombre)) throw new Error(`Identificador de reporte inválido: ${nombre}`);
  return `"${ALIAS}"."${nombre}"`;
}

/** node-pg da numeric y bigint como texto y date como Date a medianoche local. */
function valorDeCelda(tipo: TipoColumna, valor: unknown): Valor {
  if (valor === null || valor === undefined) return null;
  switch (tipo) {
    case 'FECHA':
      return valor instanceof Date ? fechaLocal(valor) : String(valor).slice(0, LONGITUD_FECHA_ISO);
    case 'FECHA_HORA':
      return valor instanceof Date ? valor.toISOString() : String(valor);
    case 'BOOLEANO':
      return Boolean(valor);
    default:
      return String(valor);
  }
}

function fechaLocal(fecha: Date): string {
  const dosDigitos = (numero: number) => String(numero).padStart(2, '0');
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
}
