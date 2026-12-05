import { DefinicionReporteInvalidaError, VistaSinAislamientoError } from '../src/domain/errores.js';
import { exigirVistaValida, type EstructuraVista } from '../src/domain/estructura-vista.js';
import { definicionPlat, ESTRUCTURA_COMPROBANTES } from './support/definiciones.js';

const sin = (columna: string): EstructuraVista => ({ ...ESTRUCTURA_COMPROBANTES, columnas: ESTRUCTURA_COMPROBANTES.columnas.filter((nombre) => nombre !== columna) });

describe('exigirVistaValida (TR-RF-096)', () => {
  const definicion = definicionPlat();

  it('acepta rep_plat.comprobantes_emitidos tal como la crea 02l_rep', () => {
    expect(() => exigirVistaValida(definicion, ESTRUCTURA_COMPROBANTES)).not.toThrow();
  });

  it('TR-CA-236: una vista sin tenant_id se rechaza por no garantizar aislamiento', () => {
    expect(() => exigirVistaValida(definicion, sin('tenant_id'))).toThrow(
      new VistaSinAislamientoError('plat.comprobantes_emitidos', 'rep_plat.comprobantes_emitidos', 'no expone tenant_id'),
    );
  });

  it('una vista sin security_invoker = true se rechaza: saltaría la RLS de la tabla base', () => {
    expect(() => exigirVistaValida(definicion, { ...ESTRUCTURA_COMPROBANTES, securityInvoker: false })).toThrow(/security_invoker = true/);
  });

  it('con alcance SUCURSAL exige sucursal_id; con alcance TENANT no', () => {
    const vistaSinSucursal = sin('sucursal_id');
    const orden = [{ columna: 'fecha_emision', direccion: 'ASC' }];
    expect(() => exigirVistaValida(definicionPlat({ orden }), vistaSinSucursal)).toThrow(VistaSinAislamientoError);
    expect(() => exigirVistaValida(definicionPlat({ orden, alcance: 'TENANT' }), vistaSinSucursal)).not.toThrow();
  });

  it('una columna, un filtro o una columna de orden que no está en la vista se rechaza, nombrándolos', () => {
    const definicionConFaltantes = definicionPlat({
      filtros: [{ nombre: 'adquirente_numero', etiqueta: 'Documento', tipo: 'TEXTO', obligatorio: false }],
      orden: [{ columna: 'creado_en', direccion: 'DESC' }],
    });
    expect(() => exigirVistaValida(definicionConFaltantes, ESTRUCTURA_COMPROBANTES)).toThrow(
      new DefinicionReporteInvalidaError(['plat.comprobantes_emitidos: la vista rep_plat.comprobantes_emitidos no tiene adquirente_numero, creado_en']),
    );
    expect(() => exigirVistaValida(definicion, sin('igv'))).toThrow(/no tiene igv/);
  });

  it('una vista que no existe se rechaza', () => {
    expect(() => exigirVistaValida(definicion, null)).toThrow(/rep_plat.comprobantes_emitidos no existe/);
  });
});
