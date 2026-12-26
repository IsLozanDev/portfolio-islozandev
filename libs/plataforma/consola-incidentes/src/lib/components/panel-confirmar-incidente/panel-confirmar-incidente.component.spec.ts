import { incidenteDetalle } from '../../../testing/doble-incidentes';
import { montarPanel } from '../../../testing/panel-de-prueba';
import { PanelConfirmarIncidenteComponent } from './panel-confirmar-incidente.component';

describe('PanelConfirmarIncidenteComponent', () => {
  it('viene prellenado con los datos del borrador y confirma con la fecha de conocimiento', async () => {
    const borrador = incidenteDetalle({ estado: 'BORRADOR', origen: 'INTEGRIDAD', fechaConocimiento: null, venceEn: null, categoriasDatos: ['Contacto'] });
    const panel = await montarPanel(PanelConfirmarIncidenteComponent, { incidente: borrador });

    expect((panel.elemento().querySelector('[data-campo="descripcion"]') as HTMLTextAreaElement).value).toBe(borrador.descripcion);
    expect(panel.elemento().querySelector('[data-categoria="Contacto"]')).not.toBeNull();

    panel.escribir('conocimiento-fecha', '10/10/2026');
    panel.escribir('conocimiento-hora', '09:00');
    await panel.enviar();

    expect(panel.cliente.confirmar).toHaveBeenCalledWith('i-1', {
      fechaConocimiento: new Date('2026-10-10T14:00:00Z'),
      descripcion: borrador.descripcion,
      categoriasDatos: ['Contacto'],
      titularesEstimados: 120,
      medidas: null,
    });
  });
});
