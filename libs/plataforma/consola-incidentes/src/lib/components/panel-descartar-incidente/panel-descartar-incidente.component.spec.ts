import { incidenteDetalle } from '../../../testing/doble-incidentes';
import { errorDeApi, montarPanel } from '../../../testing/panel-de-prueba';
import { PanelDescartarIncidenteComponent } from './panel-descartar-incidente.component';

describe('PanelDescartarIncidenteComponent', () => {
  const montar = () => montarPanel(PanelDescartarIncidenteComponent, { incidente: incidenteDetalle({ estado: 'BORRADOR' }) });

  it('exige motivo y descarta con él', async () => {
    const panel = await montar();
    await panel.enviar();
    expect(panel.cliente.descartar).not.toHaveBeenCalled();

    panel.escribir('motivo', 'La rotura fue en una tabla sin datos personales');
    await panel.enviar();

    expect(panel.cliente.descartar).toHaveBeenCalledWith('i-1', 'La rotura fue en una tabla sin datos personales');
    expect(panel.elemento().querySelector('[data-accion="descartar"]')?.classList).toContain('vit-destructivo');
  });

  it('un error sin campo queda en la franja del panel', async () => {
    const panel = await montar();
    panel.cliente.descartar.mockRejectedValue(errorDeApi(503, 'AUDITORIA_NO_DISPONIBLE', 'La auditoría no está disponible'));
    panel.escribir('motivo', 'Sin datos personales');

    await panel.enviar();

    expect(panel.cerrar).not.toHaveBeenCalled();
    expect(panel.elemento().querySelector('[data-error="panel"]')?.textContent).toContain('La auditoría no está disponible');
  });
});
