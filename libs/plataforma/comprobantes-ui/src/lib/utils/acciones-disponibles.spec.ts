import { PERMISOS_FE_UI } from '../models/permisos-fe';
import { accionesDisponibles } from './acciones-disponibles';

const conPermisos =
  (...permisos: string[]) =>
  (permiso: string) =>
    permisos.includes(permiso);
const TODOS = conPermisos(PERMISOS_FE_UI.reenviar, PERMISOS_FE_UI.baja, PERMISOS_FE_UI.pdf, PERMISOS_FE_UI.notaCredito);
const FACTURA = { tipo: '01', modoEnvio: 'INDIVIDUAL' } as const;

describe('accionesDisponibles', () => {
  it('pendiente individual con plat.fe.reenviar → Reenviar, sin baja', () => {
    expect(accionesDisponibles({ ...FACTURA, estado: 'PENDIENTE_ENVIO' }, TODOS)).toMatchObject({ reenviar: true, comunicarBaja: false, notaCredito: false });
  });

  it('pendiente individual sin plat.fe.reenviar → nada', () => {
    expect(accionesDisponibles({ ...FACTURA, estado: 'PENDIENTE_ENVIO' }, conPermisos(PERMISOS_FE_UI.baja))).toMatchObject({ reenviar: false, comunicarBaja: false });
  });

  it('pendiente que va por resumen diario → nada', () => {
    expect(accionesDisponibles({ tipo: '03', estado: 'PENDIENTE_ENVIO', modoEnvio: 'RESUMEN' }, TODOS)).toMatchObject({ reenviar: false, comunicarBaja: false });
  });

  it.each(['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'] as const)('%s con plat.fe.baja → Comunicar baja, sin Reenviar', (estado) => {
    expect(accionesDisponibles({ ...FACTURA, estado }, TODOS)).toMatchObject({ reenviar: false, comunicarBaja: true });
  });

  it('aceptado sin plat.fe.baja → sin Comunicar baja', () => {
    expect(accionesDisponibles({ ...FACTURA, estado: 'ACEPTADO' }, conPermisos(PERMISOS_FE_UI.reenviar))).toMatchObject({ comunicarBaja: false });
  });

  it('TR-CA-160: un rechazado no muestra Reenviar ni Comunicar baja', () => {
    expect(accionesDisponibles({ ...FACTURA, estado: 'RECHAZADO' }, TODOS)).toMatchObject({ reenviar: false, comunicarBaja: false });
  });

  it('el PDF A4 depende solo de plat.fe.pdf', () => {
    expect(accionesDisponibles({ ...FACTURA, estado: 'RECHAZADO' }, TODOS).descargarPdf).toBe(true);
    expect(accionesDisponibles({ ...FACTURA, estado: 'ACEPTADO' }, conPermisos(PERMISOS_FE_UI.baja)).descargarPdf).toBe(false);
  });

  describe('nota de crédito (spec 58b)', () => {
    it.each([
      ['01', 'ACEPTADO'],
      ['03', 'ACEPTADO_CON_OBSERVACIONES'],
    ] as const)('tipo %s %s con plat.fe.nota_credito → Nota de crédito', (tipo, estado) => {
      expect(accionesDisponibles({ tipo, estado, modoEnvio: 'INDIVIDUAL' }, TODOS).notaCredito).toBe(true);
    });

    it.each(['07', '08'] as const)('sobre una nota (tipo %s) → no', (tipo) => {
      expect(accionesDisponibles({ tipo, estado: 'ACEPTADO', modoEnvio: 'INDIVIDUAL' }, TODOS).notaCredito).toBe(false);
    });

    it.each(['PENDIENTE_ENVIO', 'RECHAZADO', 'ANULADO'] as const)('factura %s → no', (estado) => {
      expect(accionesDisponibles({ ...FACTURA, estado }, TODOS).notaCredito).toBe(false);
    });

    it('sin plat.fe.nota_credito → no', () => {
      expect(accionesDisponibles({ ...FACTURA, estado: 'ACEPTADO' }, conPermisos(PERMISOS_FE_UI.baja)).notaCredito).toBe(false);
    });
  });
});
