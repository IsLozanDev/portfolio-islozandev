import { TRABAJOS_RESUMENES_FE, type TrabajoResumenFe } from '@vitrina/plataforma/comprobantes';
import { TareaResumenesFe } from '../src/envios-fe/tarea-resumenes-fe.js';

const TRABAJO: TrabajoResumenFe = { tenantId: '0193f3a0-0000-7000-8000-000000000001', clase: 'BAJA', documentoId: '0193f3a0-0000-7000-8000-000000000002' };

describe('TareaResumenesFe (spec 55)', () => {
  const llamadas: string[] = [];
  const tarea = new TareaResumenesFe(
    process.env.REDIS_URL ?? 'redis://localhost:6379',
    900_000,
    { ejecutar: async () => (llamadas.push('barrer'), { emisores: 0, fallidos: 0 }) },
    { ejecutar: async (trabajo) => void llamadas.push(`enviar ${trabajo.clase}`) },
    { ejecutar: async (trabajo) => void llamadas.push(`consultar ${trabajo.clase}`) },
    () => undefined,
    () => undefined,
  );

  afterAll(() => tarea.beforeApplicationShutdown());

  it('reparte el envío, la consulta del ticket y el barrido según el nombre del trabajo', async () => {
    await tarea.procesar({ name: TRABAJOS_RESUMENES_FE.enviar, data: TRABAJO });
    await tarea.procesar({ name: TRABAJOS_RESUMENES_FE.consultar, data: TRABAJO });
    await tarea.procesar({ name: TRABAJOS_RESUMENES_FE.barrer, data: TRABAJO });
    expect(llamadas).toEqual(['enviar BAJA', 'consultar BAJA', 'barrer']);
  });
});
