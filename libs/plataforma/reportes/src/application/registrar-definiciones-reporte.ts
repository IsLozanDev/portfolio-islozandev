import { DefinicionReporte } from '../domain/definicion-reporte.js';
import { DefinicionReporteInvalidaError } from '../domain/errores.js';
import { exigirVistaValida } from '../domain/estructura-vista.js';
import { exigirUnicos } from '../domain/lectura-json.js';
import type { InspectorVistas } from './ports/inspector-vistas.js';
import type { CambiosDefiniciones, DefinicionGuardada, RepositorioDefinicionesReporte } from './ports/repositorio-definiciones.js';

/** Bloque `reportes` del manifiesto; producto, versión y permisos salen de la raíz. */
export interface EntradaDefinicionesReporte {
  productoCodigo: string;
  version: string;
  /** Códigos de `permisos` del mismo manifiesto. */
  permisosDeclarados: readonly string[];
  reportes: unknown;
}

export interface ResumenReportes {
  creados: number;
  actualizados: number;
  desactivados: number;
  sinCambios: number;
}

/**
 * TR-RF-096: registra las definiciones de reporte del manifiesto de un producto. Si una falla no se registra ninguna;
 * aplicar dos veces el mismo manifiesto da 0 cambios (TR-RNF-120).
 */
export class RegistrarDefinicionesReporte {
  constructor(
    private readonly repositorio: RepositorioDefinicionesReporte,
    private readonly inspector: InspectorVistas,
  ) {}

  /** Solo la forma, sin base: el CLI lo llama antes de aplicar el manifiesto de seg. */
  validar(entrada: EntradaDefinicionesReporte): DefinicionReporte[] {
    if (!Array.isArray(entrada.reportes)) throw new DefinicionReporteInvalidaError(['reportes: debe ser un arreglo']);
    const contexto = { productoCodigo: entrada.productoCodigo, permisosDeclarados: new Set(entrada.permisosDeclarados) };
    const detalles: string[] = [];
    const definiciones: DefinicionReporte[] = [];
    entrada.reportes.forEach((reporte: unknown, indice) => {
      try {
        definiciones.push(DefinicionReporte.crear(reporte, contexto, `reportes[${indice}]`));
      } catch (error) {
        if (!(error instanceof DefinicionReporteInvalidaError)) throw error;
        detalles.push(...error.detalles);
      }
    });
    exigirUnicos(
      definiciones.map((definicion) => definicion.codigo),
      'reportes',
      detalles,
    );
    if (detalles.length > 0) throw new DefinicionReporteInvalidaError(detalles);
    return definiciones;
  }

  async ejecutar(entrada: EntradaDefinicionesReporte): Promise<ResumenReportes> {
    const definiciones = this.validar(entrada);
    for (const definicion of definiciones) exigirVistaValida(definicion, await this.inspector.estructuraDe(definicion.vista));

    return this.repositorio.transaccion(async (sesion) => {
      const cambios = calcularCambios(definiciones, await sesion.deProducto(entrada.productoCodigo));
      const resumen: ResumenReportes = {
        creados: cambios.crear.length,
        actualizados: cambios.actualizar.length,
        desactivados: cambios.desactivar.length,
        sinCambios: definiciones.length - cambios.crear.length - cambios.actualizar.length,
      };
      if (hayCambios(cambios)) await sesion.aplicar(cambios, entrada.version);
      return resumen;
    });
  }
}

/** Misma huella y activa: nada que hacer. Una inactiva que vuelve al manifiesto se reactiva. */
function calcularCambios(declaradas: readonly DefinicionReporte[], guardadas: readonly DefinicionGuardada[]): CambiosDefiniciones {
  const porCodigo = new Map(guardadas.map((guardada) => [guardada.codigo, guardada]));
  const cambios: CambiosDefiniciones = { crear: [], actualizar: [], desactivar: [] };
  for (const definicion of declaradas) {
    const guardada = porCodigo.get(definicion.codigo);
    if (!guardada) cambios.crear.push(definicion);
    else if (guardada.huella !== definicion.huella || !guardada.activo) cambios.actualizar.push(definicion);
  }
  const codigosDeclarados = new Set(declaradas.map((definicion) => definicion.codigo));
  cambios.desactivar = guardadas.filter((guardada) => guardada.activo && !codigosDeclarados.has(guardada.codigo)).map((guardada) => guardada.codigo);
  return cambios;
}

function hayCambios(cambios: CambiosDefiniciones): boolean {
  return cambios.crear.length + cambios.actualizar.length + cambios.desactivar.length > 0;
}
