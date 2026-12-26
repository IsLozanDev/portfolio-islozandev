import { incidenteDetalle } from '../../../testing/doble-incidentes';
import { errorDeApi, montarPanel } from '../../../testing/panel-de-prueba';
import { PanelNotificacionAnpdComponent } from './panel-notificacion-anpd.component';

/** Conocido el 10/10/2026 09:00 de Lima: vence el 12/10/2026 09:00. */
const INCIDENTE = incidenteDetalle({ fechaConocimiento: new Date('2026-10-10T14:00:00Z'), venceEn: new Date('2026-10-12T14:00:00Z') });

describe('PanelNotificacionAnpdComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-13T20:00:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  const montar = () => montarPanel(PanelNotificacionAnpdComponent, { incidente: INCIDENTE });

  it('en plazo no pide justificación; confirma antes de enviar y cierra con el detalle', async () => {
    const panel = await montar();
    panel.escribir('notificacion-fecha', '11/10/2026');
    panel.escribir('notificacion-hora', '15:00');

    expect(panel.elemento().querySelector('[data-campo="justificacion"]')).toBeNull();
    await panel.enviar();

    expect(panel.avisos.confirmar).toHaveBeenCalledOnce();
    expect(panel.cliente.notificarAnpd).toHaveBeenCalledWith('i-1', { notificadoEn: new Date('2026-10-11T20:00:00Z'), justificacion: null });
    expect(panel.cerrar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'guardado' }));
  });

  it('después de vence_en la justificación aparece y es obligatoria', async () => {
    const panel = await montar();
    panel.escribir('notificacion-fecha', '12/10/2026');
    panel.escribir('notificacion-hora', '10:00');

    expect(panel.elemento().querySelector('[data-franja="tardia"]')).not.toBeNull();
    await panel.enviar();
    expect(panel.cliente.notificarAnpd).not.toHaveBeenCalled();
    expect(panel.avisos.confirmar).not.toHaveBeenCalled();
    expect(panel.elemento().textContent).toContain('Explique por qué se notificó después del plazo.');

    panel.escribir('justificacion', 'Se confirmó el alcance el día 3');
    await panel.enviar();
    expect(panel.cliente.notificarAnpd).toHaveBeenCalledWith('i-1', { notificadoEn: new Date('2026-10-12T15:00:00Z'), justificacion: 'Se confirmó el alcance el día 3' });
  });

  it('si no se confirma no envía; anterior al conocimiento no se acepta', async () => {
    const panel = await montar();
    panel.avisos.confirmar.mockResolvedValue(false);
    panel.escribir('notificacion-fecha', '11/10/2026');
    panel.escribir('notificacion-hora', '15:00');
    await panel.enviar();
    expect(panel.cliente.notificarAnpd).not.toHaveBeenCalled();

    panel.escribir('notificacion-fecha', '09/10/2026');
    await panel.enviar();
    expect(panel.elemento().textContent).toContain('No puede ser anterior a la fecha de conocimiento.');
  });

  it('un 409 cierra el panel para que la página avise y recargue', async () => {
    const panel = await montar();
    panel.cliente.notificarAnpd.mockRejectedValue(errorDeApi(409, 'CONFLICTO_VERSION', 'Cambió'));
    panel.escribir('notificacion-fecha', '11/10/2026');
    panel.escribir('notificacion-hora', '15:00');

    await panel.enviar();

    expect(panel.cerrar).toHaveBeenCalledWith({ tipo: 'conflicto' });
  });
});
