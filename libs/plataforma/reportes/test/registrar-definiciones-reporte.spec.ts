import type { InspectorVistas } from '../src/application/ports/inspector-vistas.js';
import type { CambiosDefiniciones, DefinicionGuardada, RepositorioDefinicionesReporte } from '../src/application/ports/repositorio-definiciones.js';
import { RegistrarDefinicionesReporte, type EntradaDefinicionesReporte } from '../src/application/registrar-definiciones-reporte.js';
import { DefinicionReporteInvalidaError, VistaSinAislamientoError } from '../src/domain/errores.js';
import type { EstructuraVista } from '../src/domain/estructura-vista.js';
import { COMPROBANTES_EMITIDOS, ESTRUCTURA_COMPROBANTES, PERMISOS_PLAT } from './support/definiciones.js';

interface FilaEnMemoria extends DefinicionGuardada {
  productoCodigo: string;
  nombre: string;
  version: string;
}

/** rep.definicion en memoria: registra cada `aplicar`. */
class DefinicionesEnMemoria implements RepositorioDefinicionesReporte {
  readonly filas = new Map<string, FilaEnMemoria>();
  readonly aplicados: CambiosDefiniciones[] = [];

  transaccion<T>(trabajo: Parameters<RepositorioDefinicionesReporte['transaccion']>[0]): Promise<T> {
    return trabajo({
      deProducto: async (producto) => [...this.filas.values()].filter((fila) => fila.productoCodigo === producto),
      aplicar: async (cambios, version) => {
        this.aplicados.push(cambios);
        for (const definicion of [...cambios.crear, ...cambios.actualizar]) {
          const { codigo, huella, productoCodigo, nombre } = definicion;
          this.filas.set(codigo, { codigo, huella, productoCodigo, nombre, version, activo: true });
        }
        for (const codigo of cambios.desactivar) this.filas.set(codigo, { ...(this.filas.get(codigo) as FilaEnMemoria), activo: false });
      },
    }) as Promise<T>;
  }
}

const VENTAS_SIN_TENANT = { ...COMPROBANTES_EMITIDOS, codigo: 'plat.ventas', vista: 'rep_plat.ventas' };
const VISTAS: Record<string, EstructuraVista> = {
  'rep_plat.comprobantes_emitidos': ESTRUCTURA_COMPROBANTES,
  'rep_plat.ventas': { ...ESTRUCTURA_COMPROBANTES, columnas: ESTRUCTURA_COMPROBANTES.columnas.filter((columna) => columna !== 'tenant_id') },
};
const inspector: InspectorVistas = { estructuraDe: async (vista) => VISTAS[vista] ?? null };

const plat = (reportes: unknown[], version = '1.38.0'): EntradaDefinicionesReporte => ({ productoCodigo: 'PLAT', version, permisosDeclarados: PERMISOS_PLAT, reportes });
const NADA = { creados: 0, actualizados: 0, desactivados: 0, sinCambios: 0 };

describe('RegistrarDefinicionesReporte (TR-RF-096, TR-RNF-120)', () => {
  let repositorio: DefinicionesEnMemoria;
  let registrar: RegistrarDefinicionesReporte;

  beforeEach(() => {
    repositorio = new DefinicionesEnMemoria();
    registrar = new RegistrarDefinicionesReporte(repositorio, inspector);
  });

  it('TR-CA-235: la primera aplicación crea el reporte; la segunda da 0 cambios y no escribe', async () => {
    expect(await registrar.ejecutar(plat([COMPROBANTES_EMITIDOS]))).toEqual({ ...NADA, creados: 1 });
    expect(await registrar.ejecutar(plat([COMPROBANTES_EMITIDOS], '1.38.0'))).toEqual({ ...NADA, sinCambios: 1 });
    expect(repositorio.aplicados).toHaveLength(1);
    expect(repositorio.filas.get('plat.comprobantes_emitidos')).toMatchObject({ activo: true, version: '1.38.0' });
  });

  it('cambiar una etiqueta actualiza la definición con la versión del manifiesto', async () => {
    await registrar.ejecutar(plat([COMPROBANTES_EMITIDOS]));
    expect(await registrar.ejecutar(plat([{ ...COMPROBANTES_EMITIDOS, nombre: 'Comprobantes del período' }], '1.38.0'))).toEqual({ ...NADA, actualizados: 1 });
    expect(repositorio.filas.get('plat.comprobantes_emitidos')).toMatchObject({ nombre: 'Comprobantes del período', version: '1.38.0' });
  });

  it('quitar la definición del manifiesto la desactiva; volver a declararla la reactiva', async () => {
    await registrar.ejecutar(plat([COMPROBANTES_EMITIDOS]));
    expect(await registrar.ejecutar(plat([]))).toEqual({ ...NADA, desactivados: 1 });
    expect(repositorio.filas.get('plat.comprobantes_emitidos')?.activo).toBe(false);
    expect(await registrar.ejecutar(plat([]))).toEqual(NADA);
    expect(await registrar.ejecutar(plat([COMPROBANTES_EMITIDOS]))).toEqual({ ...NADA, actualizados: 1 });
    expect(repositorio.filas.get('plat.comprobantes_emitidos')?.activo).toBe(true);
  });

  it('las definiciones de otro producto no se desactivan', async () => {
    repositorio.filas.set('rest.ventas', { codigo: 'rest.ventas', huella: 'x', activo: true, productoCodigo: 'REST', nombre: 'Ventas', version: '1.0.0' });
    await registrar.ejecutar(plat([]));
    expect(repositorio.filas.get('rest.ventas')?.activo).toBe(true);
  });

  it('TR-CA-236: si una vista no expone tenant_id no se registra ninguna del manifiesto', async () => {
    await expect(registrar.ejecutar(plat([COMPROBANTES_EMITIDOS, VENTAS_SIN_TENANT]))).rejects.toThrow(VistaSinAislamientoError);
    expect(repositorio.aplicados).toEqual([]);
  });

  it('una forma inválida o códigos repetidos se rechazan sin consultar la base, con todos los detalles', () => {
    const malo = { ...COMPROBANTES_EMITIDOS, permiso: 'plat.reporte.inventado' };
    expect(() => registrar.validar(plat([COMPROBANTES_EMITIDOS, COMPROBANTES_EMITIDOS, malo]))).toThrow(
      new DefinicionReporteInvalidaError([
        'reportes[2].permiso: plat.reporte.inventado no está declarado en los permisos del manifiesto',
        'reportes: plat.comprobantes_emitidos está repetido',
      ]),
    );
    expect(() => registrar.validar({ ...plat([]), reportes: {} })).toThrow(new DefinicionReporteInvalidaError(['reportes: debe ser un arreglo']));
  });
});
