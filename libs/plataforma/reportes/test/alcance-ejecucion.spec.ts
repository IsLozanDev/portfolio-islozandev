import { resolverAlcance, separarSucursalPedida } from '../src/domain/alcance-ejecucion.js';
import { AlcanceTenantRequeridoError, FiltroInvalidoError, SucursalFueraDeAlcanceError } from '../src/domain/errores.js';

const SURCO = '0193f3a0-0000-7000-8000-000000000102';
const MIRAFLORES = '0193f3a0-0000-7000-8000-000000000103';
const SUCURSAL = { alcance: 'SUCURSAL' } as const;
const TENANT = { alcance: 'TENANT' } as const;

describe('resolverAlcance (como la auditoría del 20b)', () => {
  it('reporte SUCURSAL y actor que alcanza el tenant: todas las sucursales, o la que pida', () => {
    expect(resolverAlcance(SUCURSAL, true, SURCO, undefined)).toEqual({ sucursalId: null });
    expect(resolverAlcance(SUCURSAL, true, SURCO, MIRAFLORES)).toEqual({ sucursalId: MIRAFLORES });
  });

  it('reporte SUCURSAL y actor de sucursal: forzado a su sucursal activa; pedir otra es 403', () => {
    expect(resolverAlcance(SUCURSAL, false, SURCO, undefined)).toEqual({ sucursalId: SURCO });
    expect(resolverAlcance(SUCURSAL, false, SURCO, SURCO)).toEqual({ sucursalId: SURCO });
    expect(() => resolverAlcance(SUCURSAL, false, SURCO, MIRAFLORES)).toThrow(SucursalFueraDeAlcanceError);
    expect(() => resolverAlcance(SUCURSAL, false, undefined, undefined)).toThrow(SucursalFueraDeAlcanceError);
  });

  it('reporte TENANT y actor que alcanza el tenant: todas las sucursales', () => {
    expect(resolverAlcance(TENANT, true, SURCO, undefined)).toEqual({ sucursalId: null });
  });

  it('reporte TENANT y actor de sucursal: 403', () => {
    expect(() => resolverAlcance(TENANT, false, SURCO, undefined)).toThrow(AlcanceTenantRequeridoError);
  });
});

describe('separarSucursalPedida', () => {
  it('en un reporte SUCURSAL, sucursal_id sale de los filtros', () => {
    expect(separarSucursalPedida(SUCURSAL, { moneda: 'PEN', sucursal_id: SURCO })).toEqual({ sucursalPedida: SURCO, filtros: { moneda: 'PEN' } });
    expect(separarSucursalPedida(SUCURSAL, { moneda: 'PEN', sucursal_id: null })).toEqual({ sucursalPedida: undefined, filtros: { moneda: 'PEN' } });
  });

  it('un sucursal_id que no es un id da FILTRO_INVALIDO', () => {
    expect(() => separarSucursalPedida(SUCURSAL, { sucursal_id: "1' OR '1'='1" })).toThrow(new FiltroInvalidoError('sucursal_id', 'debe ser el id de una sucursal'));
  });

  it('en un reporte TENANT queda entre los filtros, para que se rechace si no está declarado', () => {
    expect(separarSucursalPedida(TENANT, { sucursal_id: SURCO })).toEqual({ sucursalPedida: undefined, filtros: { sucursal_id: SURCO } });
  });
});
