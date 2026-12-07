import { RegistrarDefinicionesReporte } from '../src/application/registrar-definiciones-reporte.js';
import { exigirVistaValida } from '../src/domain/estructura-vista.js';
import { PERMISOS_REP } from '../src/domain/permisos-rep.js';
import { ESTRUCTURA_COMPROBANTES, MANIFIESTO_PLAT, PERMISOS_PLAT } from './support/definiciones.js';

const PERMISO_REPORTE = 'plat.reporte.comprobantes_emitidos';

describe('Manifiesto PLAT 1.38.0: parte de rep (spec 80)', () => {
  const permisosDe = (rol: string) => MANIFIESTO_PLAT.roles_predefinidos.find((predefinido) => predefinido.codigo === rol)?.permisos ?? [];

  it('está en la versión 1.44.0', () => {
    expect(MANIFIESTO_PLAT.version).toBe('1.44.0');
  });

  it('declara plat.reporte.ejecutar y el permiso del reporte, con alcance mínimo SUCURSAL y no sensibles; los dos en PLAT_PROPIETARIO', () => {
    const permisos = MANIFIESTO_PLAT.permisos.filter((permiso) => permiso.codigo.startsWith('plat.reporte.'));
    expect(permisos.map((permiso) => [permiso.codigo, permiso.alcance_minimo, permiso.sensible])).toEqual([
      [PERMISOS_REP.ejecutar, 'SUCURSAL', false],
      [PERMISO_REPORTE, 'SUCURSAL', false],
    ]);
    expect(permisosDe('PLAT_PROPIETARIO')).toEqual(expect.arrayContaining([PERMISOS_REP.ejecutar, PERMISO_REPORTE]));
  });

  it('el reporte plat.comprobantes_emitidos es válido y encaja con la vista de 02l_rep', () => {
    const registrar = new RegistrarDefinicionesReporte({ transaccion: async () => Promise.reject(new Error('sin base')) }, { estructuraDe: async () => null });
    const [definicion] = registrar.validar({ productoCodigo: 'PLAT', version: MANIFIESTO_PLAT.version, permisosDeclarados: PERMISOS_PLAT, reportes: MANIFIESTO_PLAT.reportes });

    expect(definicion).toMatchObject({ codigo: 'plat.comprobantes_emitidos', alcance: 'SUCURSAL', datosPersonales: false, permiso: PERMISO_REPORTE });
    expect(definicion.filtros.filter((filtro) => filtro.obligatorio).map((filtro) => filtro.nombre)).toEqual(['fecha_emision', 'moneda']);
    expect(() => exigirVistaValida(definicion, ESTRUCTURA_COMPROBANTES)).not.toThrow();
  });
});
