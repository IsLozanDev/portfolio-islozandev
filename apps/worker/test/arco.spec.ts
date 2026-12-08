import { CorreoTitularNotificaciones } from '../src/auditoria/correo-titular.notificaciones.js';
import { PATRON_PLAZOS_ARCO_DEFECTO, ZONA_PLAZOS_ARCO } from '../src/auditoria/tarea-plazos-arco.js';
import { cargarConfig } from '../src/config/env.js';

const ENV_BASE = { DATABASE_URL: 'postgres://nadie:clave-local@127.0.0.1:5432/vitrina', REDIS_URL: 'redis://127.0.0.1:6379', SUPABASE_URL: 'https://prueba.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_prueba' };
const EVENTO = '0193f3a0-0000-7000-8000-00000000e001';

describe('solicitudes ARCO en el worker (spec 64)', () => {
  it('AUD_PLAZOS_ARCO_CRON es por defecto las 07:00 de Lima y se puede cambiar; un cron inválido no arranca', () => {
    expect(cargarConfig(ENV_BASE).AUD_PLAZOS_ARCO_CRON).toBe(PATRON_PLAZOS_ARCO_DEFECTO);
    expect([PATRON_PLAZOS_ARCO_DEFECTO, ZONA_PLAZOS_ARCO]).toEqual(['0 7 * * *', 'America/Lima']);
    expect(cargarConfig({ ...ENV_BASE, AUD_PLAZOS_ARCO_CRON: '30 6 * * *' }).AUD_PLAZOS_ARCO_CRON).toBe('30 6 * * *');
    expect(() => cargarConfig({ ...ENV_BASE, AUD_PLAZOS_ARCO_CRON: 'cada mañana' })).toThrow('AUD_PLAZOS_ARCO_CRON');
  });

  it('la constancia va por TR-NOT como transaccional al correo del titular, con el event_id como clave de idempotencia', async () => {
    const enviados: unknown[] = [];
    const correo = new CorreoTitularNotificaciones({ enviar: async (comando) => (enviados.push(comando), { id: 'm1' }) as never });
    const variables = { numero: 'ARCO-2026-00001', derecho: 'acceso', recibida_en: '12/10/2026', vence_en: '04/11/2026' };

    await correo.enviar({ plantilla: 'ARCO_CONSTANCIA', correo: 'juana@correo.pe', variables, claveIdempotencia: EVENTO });
    expect(enviados).toEqual([
      { plantilla: 'ARCO_CONSTANCIA', destinatario: { correo: 'juana@correo.pe' }, variables, finalidad: 'TRANSACCIONAL', claveIdempotencia: EVENTO },
    ]);
  });
});
