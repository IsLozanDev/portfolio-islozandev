import { resolverAlcance, separarSucursalPedida } from '../domain/alcance-ejecucion.js';
import type { ColumnaReporte } from '../domain/columna-reporte.js';
import type { DefinicionReporte } from '../domain/definicion-reporte.js';
import { ReporteDemasiadoGrandeError } from '../domain/errores.js';
import { interpretarFiltros } from '../domain/filtro-reporte.js';
import { MAXIMO_FILAS_SINCRONO } from '../domain/limites.js';
import { ACCION_EJECUTAR_REPORTE } from '../domain/permisos-rep.js';
import { reporteVisible, type DependenciasReportes } from './dependencias-reportes.js';
import type { ConsultaReporte, FilaReporte, Pagina, TotalesReporte } from './ports/motor-reportes.js';

export interface SolicitudEjecucion extends Pagina {
  filtros: Readonly<Record<string, unknown>>;
}

export interface ResultadoReporte extends Pagina {
  columnas: ColumnaReporte[];
  filas: FilaReporte[];
  totalFilas: number;
  totales: TotalesReporte;
}

const ENTIDAD_AUDITADA = 'reporte';

/**
 * TR-RF-097, parte síncrona: una página del reporte con el alcance del actor y los totales de todo el filtro, hasta
 * MAXIMO_FILAS_SINCRONO filas. Con datos personales queda un registro rep.reporte.ejecutar en la auditoría.
 */
export class EjecutarReporte {
  constructor(private readonly dependencias: DependenciasReportes) {}

  ejecutar(codigo: string, solicitud: SolicitudEjecucion): Promise<ResultadoReporte> {
    return this.dependencias.unidadDeTrabajo.run(async () => {
      const definicion = await reporteVisible(this.dependencias, codigo);
      const consulta = await this.consultaDe(definicion, solicitud.filtros);
      const { motor } = this.dependencias;

      const totalFilas = await motor.contar(consulta);
      if (totalFilas > MAXIMO_FILAS_SINCRONO) throw new ReporteDemasiadoGrandeError(totalFilas, MAXIMO_FILAS_SINCRONO);
      const pagina = { pagina: solicitud.pagina, tamano: solicitud.tamano };
      const filas = await motor.pagina(consulta, pagina);
      const totales = await motor.totales(consulta);
      if (definicion.datosPersonales) await this.auditar(definicion, solicitud.filtros, totalFilas);
      return { columnas: definicion.columnas, filas, totalFilas, totales, ...pagina };
    });
  }

  /** Filtros validados contra la definición y la sucursal que el alcance del actor permite ver. */
  private async consultaDe(definicion: DefinicionReporte, valores: Readonly<Record<string, unknown>>): Promise<ConsultaReporte> {
    const { contexto, alcanceActor, reloj } = this.dependencias;
    const { sucursalPedida, filtros } = separarSucursalPedida(definicion, valores);
    const condiciones = interpretarFiltros(definicion, filtros);
    const { tenantId, branchId, actorId } = contexto.current();
    const alcanzaTenant = actorId !== undefined && (await alcanceActor.alcanzaTenant(actorId, definicion.permiso, reloj.now()));
    const { sucursalId } = resolverAlcance(definicion, alcanzaTenant, branchId, sucursalPedida);
    return { definicion, tenantId, sucursalId, condiciones };
  }

  /** Los filtros van tal cual: son el criterio de lo que se vio. Nunca a logs (TR-RNF-026). */
  private auditar(definicion: DefinicionReporte, filtros: Readonly<Record<string, unknown>>, filas: number): Promise<void> {
    return this.dependencias.auditoria.registrar({
      accion: ACCION_EJECUTAR_REPORTE,
      entidadTipo: ENTIDAD_AUDITADA,
      entidadId: definicion.codigo,
      despues: { filtros, filas },
    });
  }
}
