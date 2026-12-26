import { incidenteDetalle } from '../../../testing/doble-incidentes';
import { montarPanel } from '../../../testing/panel-de-prueba';
import { PanelMedidasIncidenteComponent } from './panel-medidas-incidente.component';

describe('PanelMedidasIncidenteComponent', () => {
  it('guarda categorías, titulares y medidas; vacíos van como null', async () => {
    const panel = await montarPanel(PanelMedidasIncidenteComponent, { incidente: incidenteDetalle({ medidas: 'Rotar claves' }) });
    panel.escribir('titulares', '');
    panel.escribir('medidas', '  ');

    await panel.enviar();

    expect(panel.cliente.actualizarMedidas).toHaveBeenCalledWith('i-1', { categoriasDatos: ['Contacto'], titularesEstimados: null, medidas: null });
  });
});
