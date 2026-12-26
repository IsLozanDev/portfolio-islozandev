import { aSolicitudArcoDetalle } from '../models/solicitud-arco';
import { aporteDePrueba, cancelacionCompletaDePrueba, cancelacionConErrorDePrueba, cancelacionDePrueba, detalleDePrueba } from '../../testing/solicitudes-de-prueba';
import { resumenesDe, seccionPendiente } from './secciones-detalle';

describe('secciones del detalle ARCO (spec 67)', () => {
  it('abre la sección del paso pendiente', () => {
    const seccionDe = (cambios: Parameters<typeof detalleDePrueba>[0]) => seccionPendiente(aSolicitudArcoDetalle(detalleDePrueba(cambios)));
    expect(seccionDe({ estado: 'REGISTRADA' })).toBe('solicitud');
    expect(seccionDe({ estado: 'EN_ATENCION' })).toBe('aportes');
    expect(seccionDe({ estado: 'EN_ATENCION', decision: 'PROCEDE' })).toBe('decision');
    expect(seccionDe({ estado: 'EN_EJECUCION', derecho: 'RECTIFICACION', decision: 'PROCEDE' })).toBe('decision');
    expect(seccionDe({ estado: 'RESPONDIDA', decision: 'PROCEDE' })).toBe('decision');
  });

  it('una cancelación pendiente o con error abre «Cancelación»; completa, «Decisión y respuesta» (spec 68b)', () => {
    expect(seccionPendiente(aSolicitudArcoDetalle(cancelacionDePrueba()))).toBe('cancelacion');
    expect(seccionPendiente(aSolicitudArcoDetalle(cancelacionConErrorDePrueba()))).toBe('cancelacion');
    expect(seccionPendiente(aSolicitudArcoDetalle(cancelacionCompletaDePrueba()))).toBe('decision');
    expect(seccionPendiente(aSolicitudArcoDetalle(cancelacionDePrueba({ estado: 'IMPROCEDENTE', decision: 'IMPROCEDENTE' })))).toBe('decision');
  });

  it('resume cada sección contraída', () => {
    const solicitud = aSolicitudArcoDetalle(
      detalleDePrueba({
        decision: 'PROCEDE_PARCIAL',
        aportes: [aporteDePrueba(), aporteDePrueba({ aportante: 'AUD', estado: 'ERROR', datos: null }), aporteDePrueba({ aportante: 'POS', estado: 'PENDIENTE' })],
      }),
    );
    expect(resumenesDe(solicitud)).toEqual({
      solicitud: 'Correo · recibida 12/10/2026 · vence 04/11/2026',
      titular: 'Juana Quispe · DNI 45678912',
      aportes: '3 aportes · 1 con error · 1 pendiente',
      cancelacion: 'Pendiente',
      decision: 'Procede en parte',
    });
  });

  it('sin aportes ni decisión lo dice', () => {
    const resumenes = resumenesDe(aSolicitudArcoDetalle(detalleDePrueba()));
    expect([resumenes.aportes, resumenes.decision]).toEqual(['Los aportes se recolectan al iniciar la atención.', 'Sin decisión']);
  });
});
