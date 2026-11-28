import { PARAMETRO_PLAZO_ENVIO_DIAS } from '../src/domain/permisos-fe.js';
import { PlazoEnvioParametros } from '../src/infrastructure/parametros/plazo-envio.parametros.js';
import { ReintentosEntreTenantsSql } from '../src/infrastructure/typeorm/reintentos-entre-tenants.sql.js';

const EMPRESA = '0193f3a0-0000-7000-8000-0000000000e1';

describe('PlazoEnvioParametros (spec 56)', () => {
  it('lee plat.fe.plazo_envio_dias con la empresa del comprobante', async () => {
    const llamadas: unknown[][] = [];
    const parametros = {
      valor: <Valor>(...argumentos: unknown[]) => {
        llamadas.push(argumentos);
        return Promise.resolve({ valor: 5 as Valor });
      },
    };

    expect(await new PlazoEnvioParametros(parametros as never).dias(EMPRESA)).toBe(5);
    expect(llamadas).toEqual([[PARAMETRO_PLAZO_ENVIO_DIAS, { empresaId: EMPRESA }]]);
  });
});

describe('ReintentosEntreTenantsSql (spec 56)', () => {
  const ahora = new Date('2026-11-28T15:00:00Z');
  const fila = { comprobante_id: '0193f3a0-0000-7000-8000-0000000000c1', tenant_id: '0193f3a0-0000-7000-8000-0000000000aa', intentos: '3' };

  it('llama a cada función con el instante y el límite, y mapea las filas', async () => {
    const llamadas: unknown[][] = [];
    const lector = new ReintentosEntreTenantsSql({
      query: (consulta, parametros) => {
        llamadas.push([consulta, parametros]);
        return Promise.resolve([fila]);
      },
    });

    const esperado = [{ comprobanteId: fila.comprobante_id, tenantId: fila.tenant_id, intentos: 3 }];
    expect(await lector.debidos(ahora, 500)).toEqual(esperado);
    expect(await lector.porAlertar(ahora, 10)).toEqual(esperado);
    expect(llamadas).toEqual([
      [expect.stringContaining('fe.reintentos_debidos($1::timestamptz, $2::integer)'), [ahora, 500]],
      [expect.stringContaining('fe.reintentos_por_alertar($1::timestamptz, $2::integer)'), [ahora, 10]],
    ]);
  });

  it('conteo llama a fe.reintentos_conteo y convierte el bigint', async () => {
    const lector = new ReintentosEntreTenantsSql({ query: (consulta) => Promise.resolve(consulta.includes('fe.reintentos_conteo()') ? [{ pendientes: '140', vencidos: '2' }] : []) });

    expect(await lector.conteo()).toEqual({ pendientes: 140, vencidos: 2 });
  });
});
