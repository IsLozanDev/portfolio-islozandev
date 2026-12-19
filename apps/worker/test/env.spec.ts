import { cargarConfig } from '../src/config/env.js';

const ENV_MINIMO = {
  DATABASE_URL: 'postgres://postgres:clave-secreta@localhost:5432/vitrina',
  REDIS_URL: 'redis://localhost:6379',
  SUPABASE_URL: 'https://prueba.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_prueba',
};

describe('configuración del worker', () => {
  test('aplica los valores por defecto del spec', () => {
    const config = cargarConfig(ENV_MINIMO);

    expect(config).toMatchObject({
      EVT_INTERVALO_MS: 1000,
      EVT_MARGEN_SEG: 2,
      EVT_LOTE: 500,
      EVT_REBARRIDO_SEG: 60,
      EVT_VENTANA_SEG: 300,
      EVT_INTENTOS: 8,
      EVT_BACKOFF_MS: 5000,
      EVT_BACKOFF_MAX_MS: 600_000,
      EVT_CONCURRENCIA: 5,
    });
  });

  test('spec 72: EVT_ESQUEMAS_ARRANQUE es estricto por defecto y solo admite estricto o aviso', () => {
    expect(cargarConfig(ENV_MINIMO).EVT_ESQUEMAS_ARRANQUE).toBe('estricto');
    expect(cargarConfig({ ...ENV_MINIMO, EVT_ESQUEMAS_ARRANQUE: '' }).EVT_ESQUEMAS_ARRANQUE).toBe('estricto');
    expect(cargarConfig({ ...ENV_MINIMO, EVT_ESQUEMAS_ARRANQUE: 'aviso' }).EVT_ESQUEMAS_ARRANQUE).toBe('aviso');
    expect(() => cargarConfig({ ...ENV_MINIMO, EVT_ESQUEMAS_ARRANQUE: 'apagado' })).toThrow('EVT_ESQUEMAS_ARRANQUE');
  });

  test('exige SUPABASE_URL y SUPABASE_SECRET_KEY: el worker lee y borra objetos de TR-ARC (regla 9, spec 33)', () => {
    const sinClave = { ...ENV_MINIMO, SUPABASE_SECRET_KEY: undefined };
    const sinUrl = { ...ENV_MINIMO, SUPABASE_URL: undefined };

    expect(() => cargarConfig(sinClave)).toThrow('SUPABASE_SECRET_KEY');
    expect(() => cargarConfig(sinUrl)).toThrow('SUPABASE_URL');
    expect(() => cargarConfig(sinClave)).not.toThrow(/sb_secret/);
  });

  test('spec 55: el resumen diario y las bajas de FE se barren cada 15 minutos por defecto', () => {
    expect(cargarConfig(ENV_MINIMO).FE_RESUMEN_CADA_MS).toBe(900_000);
    expect(cargarConfig({ ...ENV_MINIMO, FE_RESUMEN_CADA_MS: '60000' }).FE_RESUMEN_CADA_MS).toBe(60_000);
  });

  test('ARC_BUCKET es archivos y ARC_LIMPIEZA_CRON las 03:45 por defecto; un cron inválido no arranca', () => {
    expect(cargarConfig(ENV_MINIMO)).toMatchObject({ ARC_BUCKET: 'archivos', ARC_LIMPIEZA_CRON: '45 3 * * *' });
    expect(cargarConfig({ ...ENV_MINIMO, ARC_LIMPIEZA_CRON: '0 4 * * *' }).ARC_LIMPIEZA_CRON).toBe('0 4 * * *');
    expect(() => cargarConfig({ ...ENV_MINIMO, ARC_LIMPIEZA_CRON: 'cada noche' })).toThrow('ARC_LIMPIEZA_CRON');
  });

  test('antivirus (spec 34): por defecto eicar, clamd en el 3310, 60 s de respuesta, 5 s de conexión y barrido cada 5 minutos', () => {
    expect(cargarConfig(ENV_MINIMO)).toMatchObject({
      ARC_ANTIVIRUS: 'eicar',
      CLAMAV_PORT: 3310,
      CLAMAV_TIMEOUT_MS: 60_000,
      CLAMAV_CONEXION_TIMEOUT_MS: 5000,
      ARC_REENCOLADO_CRON: '*/5 * * * *',
    });
    expect(cargarConfig(ENV_MINIMO).CLAMAV_HOST).toBeUndefined();
    expect(() => cargarConfig({ ...ENV_MINIMO, ARC_REENCOLADO_CRON: 'cada rato' })).toThrow('ARC_REENCOLADO_CRON');
    expect(() => cargarConfig({ ...ENV_MINIMO, ARC_ANTIVIRUS: 'otro' })).toThrow('ARC_ANTIVIRUS');
  });

  test('con APP_ENV=production y eicar (o sin definir) el worker no arranca', () => {
    // Spec 41: en producción las claves maestras son obligatorias.
    const produccion = { ...ENV_MINIMO, APP_ENV: 'production', RESEND_API_KEY: 're_prueba', RESEND_WEBHOOK_SECRET: 'whsec_prueba', NOT_REMITENTE: 'Vitrina <a@vitrina.pe>', NOT_SAL_DESTINO: 'n'.repeat(32), NOT_CLAVE_ENLACE_PREFERENCIAS: 'e'.repeat(32), NOT_URL_PREFERENCIAS: 'https://admin.vitrina.pe', OBS_SAL_DOCUMENTO: 's'.repeat(32), SEC_CLAVES_MAESTRAS: `1:${Buffer.alloc(32, 1).toString('base64')}`, SEC_CLAVE_ACTIVA: '1' };

    expect(() => cargarConfig(produccion)).toThrow('Variables de entorno inválidas: ARC_ANTIVIRUS: custom');
    expect(() => cargarConfig({ ...produccion, ARC_ANTIVIRUS: 'eicar' })).toThrow('Variables de entorno inválidas: ARC_ANTIVIRUS: custom');
    expect(cargarConfig({ ...produccion, ARC_ANTIVIRUS: 'clamav', CLAMAV_HOST: 'clamav.railway.internal' })).toMatchObject({
      ARC_ANTIVIRUS: 'clamav',
      CLAMAV_HOST: 'clamav.railway.internal',
    });
  });

  test('en staging eicar no bloquea el arranque', () => {
    const staging = { ...ENV_MINIMO, APP_ENV: 'staging', OBS_SAL_DOCUMENTO: 's'.repeat(32) };

    expect(cargarConfig(staging).ARC_ANTIVIRUS).toBe('eicar');
  });

  test('clamav sin CLAMAV_HOST no arranca, en cualquier ambiente', () => {
    expect(() => cargarConfig({ ...ENV_MINIMO, ARC_ANTIVIRUS: 'clamav' })).toThrow('Variables de entorno inválidas: CLAMAV_HOST: custom');
    expect(cargarConfig({ ...ENV_MINIMO, ARC_ANTIVIRUS: 'clamav', CLAMAV_HOST: 'localhost', CLAMAV_PORT: '13310' })).toMatchObject({
      CLAMAV_HOST: 'localhost',
      CLAMAV_PORT: 13310,
    });
  });

  test('un valor inválido falla sin mostrar la URL con la clave', () => {
    const invocar = () => cargarConfig({ ...ENV_MINIMO, REDIS_URL: 'http://localhost', EVT_LOTE: '0' });

    expect(invocar).toThrow('Variables de entorno inválidas: REDIS_URL: invalid_format; EVT_LOTE: too_small');
    expect(invocar).not.toThrow(/clave-secreta/);
  });
});
