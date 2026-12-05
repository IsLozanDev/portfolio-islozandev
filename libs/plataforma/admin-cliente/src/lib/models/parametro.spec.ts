import {
  DETALLE_SABADO_HABIL,
  EMPRESA_SABORES,
  RESPUESTA_DETALLE_SABADO_HABIL,
  RESPUESTA_SABADO_HABIL,
  SABADO_HABIL,
  SUCURSAL_CAYMA,
} from '../../testing/parametros-de-prueba';
import { cuerpoNuevoValor, respuestaADetalleParametro, respuestaAParametro } from './parametro';

describe('mapeo de parámetros (spec 61)', () => {
  it('pasa la fila de la lista a camelCase, con editable y el efectivo', () => {
    expect(respuestaAParametro(RESPUESTA_SABADO_HABIL)).toEqual(SABADO_HABIL);
  });

  it('pasa el detalle con sus niveles y no mapea modificado_por', () => {
    const conAutor = {
      ...RESPUESTA_DETALLE_SABADO_HABIL,
      niveles: RESPUESTA_DETALLE_SABADO_HABIL.niveles.map((nivel) => ({ ...nivel, modificado_por: 'u-ana' })),
    };

    expect(respuestaADetalleParametro(conAutor)).toEqual(DETALLE_SABADO_HABIL);
  });

  it.each([
    ['tenant', { alcance: 'TENANT', empresaId: null, sucursalId: null, valor: false }, { alcance: 'TENANT', valor: false }],
    ['empresa', { alcance: 'EMPRESA', empresaId: EMPRESA_SABORES, sucursalId: null, valor: 700 }, { alcance: 'EMPRESA', empresa_id: EMPRESA_SABORES, valor: 700 }],
    ['sucursal', { alcance: 'SUCURSAL', empresaId: null, sucursalId: SUCURSAL_CAYMA, valor: true }, { alcance: 'SUCURSAL', sucursal_id: SUCURSAL_CAYMA, valor: true }],
  ] as const)('el cuerpo de un valor de %s no envía los ids que no aplican', (_nivel, nuevo, cuerpo) => {
    expect(cuerpoNuevoValor(nuevo)).toEqual(cuerpo);
  });
});
