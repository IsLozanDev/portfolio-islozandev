import { cargarConfig } from '../src/config/env.js';

const ENV_BASE = { DATABASE_URL: 'postgres://nadie:clave-local@127.0.0.1:5432/vitrina', REDIS_URL: 'redis://127.0.0.1:6379', SUPABASE_URL: 'https://prueba.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_prueba' };

describe('Configuración de la verificación de dominios propios (spec 83)', () => {
  it('corre cada 10 min por defecto y acepta otro intervalo', () => {
    expect(cargarConfig(ENV_BASE).CMS_VERIFICACION_CADA_MS).toBe(600_000);
    expect(cargarConfig({ ...ENV_BASE, CMS_VERIFICACION_CADA_MS: '60000' }).CMS_VERIFICACION_CADA_MS).toBe(60_000);
  });

  it('un intervalo no positivo no arranca', () => {
    expect(() => cargarConfig({ ...ENV_BASE, CMS_VERIFICACION_CADA_MS: '0' })).toThrow('CMS_VERIFICACION_CADA_MS');
  });
});
