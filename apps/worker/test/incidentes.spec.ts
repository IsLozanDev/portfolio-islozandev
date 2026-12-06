import { PLAZOS_INCIDENTES_CADA_MS_DEFECTO } from '../src/auditoria/tarea-plazos-incidentes.js';
import { TenantOperadorNoEncontradoError, TenantOperadorOrg } from '../src/auditoria/tenant-operador.org.js';
import { cargarConfig } from '../src/config/env.js';

const ENV_BASE = { DATABASE_URL: 'postgres://nadie:clave-local@127.0.0.1:5432/vitrina', REDIS_URL: 'redis://127.0.0.1:6379', SUPABASE_URL: 'https://prueba.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_prueba' };
const OPERADOR = '0193f3a0-0000-7000-8000-000000000001';

describe('incidentes de seguridad de datos en el worker (spec 63)', () => {
  it('los plazos se revisan cada 15 min por defecto y el tenant operador es «plataforma»; ambos se pueden cambiar', () => {
    const config = cargarConfig(ENV_BASE);
    expect(config.AUD_PLAZOS_INCIDENTES_CADA_MS).toBe(PLAZOS_INCIDENTES_CADA_MS_DEFECTO);
    expect(PLAZOS_INCIDENTES_CADA_MS_DEFECTO).toBe(900_000);
    expect(config.ORG_TENANT_OPERADOR).toBe('plataforma');
    const cambiada = cargarConfig({ ...ENV_BASE, AUD_PLAZOS_INCIDENTES_CADA_MS: '60000', ORG_TENANT_OPERADOR: 'operacion' });
    expect([cambiada.AUD_PLAZOS_INCIDENTES_CADA_MS, cambiada.ORG_TENANT_OPERADOR]).toEqual([60_000, 'operacion']);
    expect(() => cargarConfig({ ...ENV_BASE, AUD_PLAZOS_INCIDENTES_CADA_MS: '0' })).toThrow('AUD_PLAZOS_INCIDENTES_CADA_MS');
  });

  it('el id del tenant operador se lee una vez por org.tenant_por_codigo', async () => {
    const consultas: unknown[][] = [];
    const operador = new TenantOperadorOrg({ query: async (...argumentos: unknown[]) => (consultas.push(argumentos), [{ id: OPERADOR }]) }, 'plataforma');

    expect([await operador.id(), await operador.id()]).toEqual([OPERADOR, OPERADOR]);
    expect(consultas).toEqual([['SELECT org.tenant_por_codigo($1::varchar) AS id', ['plataforma']]]);
  });

  it('sin tenant operador en org falla sin cachear, para reintentar en la próxima entrega', async () => {
    const respuestas = [[{ id: null }], [{ id: OPERADOR }]];
    const operador = new TenantOperadorOrg({ query: async () => respuestas.shift() ?? [] }, 'plataforma');

    await expect(operador.id()).rejects.toBeInstanceOf(TenantOperadorNoEncontradoError);
    expect(await operador.id()).toBe(OPERADOR);
  });
});
