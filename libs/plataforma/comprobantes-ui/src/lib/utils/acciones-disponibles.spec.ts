import { PERMISOS_FE_UI } from '../models/permisos-fe';
import { accionesDisponibles } from './acciones-disponibles';

const conPermisos =
  (...permisos: string[]) =>
  (permiso: string) =>
    permisos.includes(permiso);
const TODOS = conPermisos(PERMISOS_FE_UI.reenviar, PERMISOS_FE_UI.baja, PERMISOS_FE_UI.pdf);

describe('accionesDisponibles', () => {
  it('pendiente individual con plat.fe.reenviar → Reenviar, sin baja', () => {
    expect(accionesDisponibles({ estado: 'PENDIENTE_ENVIO', modoEnvio: 'INDIVIDUAL' }, TODOS)).toMatchObject({ reenviar: true, comunicarBaja: false });
  });

  it('pendiente individual sin plat.fe.reenviar → nada', () => {
    expect(accionesDisponibles({ estado: 'PENDIENTE_ENVIO', modoEnvio: 'INDIVIDUAL' }, conPermisos(PERMISOS_FE_UI.baja))).toMatchObject({ reenviar: false, comunicarBaja: false });
  });

  it('pendiente que va por resumen diario → nada', () => {
    expect(accionesDisponibles({ estado: 'PENDIENTE_ENVIO', modoEnvio: 'RESUMEN' }, TODOS)).toMatchObject({ reenviar: false, comunicarBaja: false });
  });

  it.each(['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'] as const)('%s con plat.fe.baja → Comunicar baja, sin Reenviar', (estado) => {
    expect(accionesDisponibles({ estado, modoEnvio: 'INDIVIDUAL' }, TODOS)).toMatchObject({ reenviar: false, comunicarBaja: true });
  });

  it('aceptado sin plat.fe.baja → sin Comunicar baja', () => {
    expect(accionesDisponibles({ estado: 'ACEPTADO', modoEnvio: 'INDIVIDUAL' }, conPermisos(PERMISOS_FE_UI.reenviar))).toMatchObject({ comunicarBaja: false });
  });

  it('TR-CA-160: un rechazado no muestra Reenviar ni Comunicar baja', () => {
    expect(accionesDisponibles({ estado: 'RECHAZADO', modoEnvio: 'INDIVIDUAL' }, TODOS)).toMatchObject({ reenviar: false, comunicarBaja: false });
  });

  it('el PDF A4 depende solo de plat.fe.pdf', () => {
    expect(accionesDisponibles({ estado: 'RECHAZADO', modoEnvio: 'INDIVIDUAL' }, TODOS).descargarPdf).toBe(true);
    expect(accionesDisponibles({ estado: 'ACEPTADO', modoEnvio: 'INDIVIDUAL' }, conPermisos(PERMISOS_FE_UI.baja)).descargarPdf).toBe(false);
  });
});
