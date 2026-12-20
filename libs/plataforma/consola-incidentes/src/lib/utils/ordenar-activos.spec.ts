import { incidenteListado } from '../../testing/doble-incidentes';
import { ordenarActivos } from './ordenar-activos';

describe('ordenarActivos', () => {
  it('abiertos por vencimiento y después los borradores del más antiguo al más reciente', () => {
    const borradorNuevo = incidenteListado({ codigo: 'B2', estado: 'BORRADOR', venceEn: null, creadoEn: new Date('2026-10-12T00:00:00Z') });
    const borradorViejo = incidenteListado({ codigo: 'B1', estado: 'BORRADOR', venceEn: null, creadoEn: new Date('2026-10-01T00:00:00Z') });
    const venceTarde = incidenteListado({ codigo: 'A2', venceEn: new Date('2026-10-14T00:00:00Z') });
    const venceAntes = incidenteListado({ codigo: 'A1', venceEn: new Date('2026-10-12T00:00:00Z') });

    expect(ordenarActivos([borradorNuevo, venceTarde, borradorViejo, venceAntes]).map((incidente) => incidente.codigo)).toEqual(['A1', 'A2', 'B1', 'B2']);
  });
});
