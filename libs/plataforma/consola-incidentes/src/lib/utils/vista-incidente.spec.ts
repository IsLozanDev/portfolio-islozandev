import { incidenteDetalle } from '../../testing/doble-incidentes';
import { formatearFechaHora } from './formato';
import { vistaDe } from './vista-incidente';

describe('vistaDe', () => {
  it('arma los resúmenes de las secciones contraídas', () => {
    const vista = vistaDe(
      incidenteDetalle({
        tenants: [
          { id: 't-1', razonSocial: 'Sabores del Perú S.A.C.', ruc: '20123456789' },
          { id: 't-2', razonSocial: null, ruc: null },
        ],
        alertas: [{ umbralHoras: 24, emitidaEn: new Date('2026-10-11T14:00:00Z') }],
        medidas: 'Se rotaron las credenciales',
      }),
    );

    expect(vista.resumenes).toEqual({
      datos: `Conocido el ${formatearFechaHora(new Date('2026-10-10T14:00:00Z'))} · 120 titulares estimados`,
      tenants: '2 tenants: Sabores del Perú S.A.C., Tenant que ya no existe',
      medidas: 'Se rotaron las credenciales',
      notificacion: 'Pendiente de notificar',
      alertas: 'Umbrales: 24 h',
    });
    expect(vista.tenants[1]).toEqual({ id: 't-2', razonSocial: 'Tenant que ya no existe', ruc: '—' });
  });

  it('el aviso de integridad solo sale en un BORRADOR de origen INTEGRIDAD', () => {
    expect(vistaDe(incidenteDetalle({ estado: 'BORRADOR', origen: 'INTEGRIDAD', venceEn: null, fechaConocimiento: null })).avisoIntegridad).toBe(true);
    expect(vistaDe(incidenteDetalle({ estado: 'BORRADOR', origen: 'MANUAL' })).avisoIntegridad).toBe(false);
    expect(vistaDe(incidenteDetalle({ estado: 'DESCARTADO', origen: 'INTEGRIDAD' })).avisoIntegridad).toBe(false);
  });

  it('sin fecha de conocimiento ni titulares, el resumen de datos es la descripción recortada', () => {
    const vista = vistaDe(incidenteDetalle({ fechaConocimiento: null, titularesEstimados: null, descripcion: 'x'.repeat(100) }));
    expect(vista.resumenes.datos).toBe('x'.repeat(80) + '…');
  });
});
