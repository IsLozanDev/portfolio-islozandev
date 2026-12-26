import { errorDeApi, montarPanel } from '../../../testing/panel-de-prueba';
import { PanelRegistrarIncidenteComponent } from './panel-registrar-incidente.component';

const AHORA = new Date('2026-10-11T20:00:00Z');

describe('PanelRegistrarIncidenteComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AHORA);
  });

  afterEach(() => vi.useRealTimers());

  async function conTenantElegido() {
    const panel = await montarPanel(PanelRegistrarIncidenteComponent);
    panel.tenants.buscar.mockResolvedValue([{ id: 't-1', codigo: 'sabores', nombre: 'Sabores' }]);
    const control = (panel.fixture.componentInstance as unknown as { formulario: { controls: { tenants: { setValue(valor: unknown): void } } } }).formulario.controls.tenants;
    return { panel, elegirTenant: () => control.setValue([{ id: 't-1', codigo: 'sabores', nombre: 'Sabores' }]) };
  }

  it('sin datos no envía y pide fecha, descripción y al menos un tenant', async () => {
    const panel = await montarPanel(PanelRegistrarIncidenteComponent);

    await panel.enviar();

    expect(panel.cliente.registrar).not.toHaveBeenCalled();
    const errores = [...panel.elemento().querySelectorAll('mat-error')].map((error) => error.textContent?.trim()).filter(Boolean);
    expect(errores).toContain('Elija al menos un tenant de la lista.');
    expect(errores).toContain('Este campo es obligatorio.');
  });

  it('una fecha de conocimiento futura no se envía', async () => {
    const { panel, elegirTenant } = await conTenantElegido();
    elegirTenant();
    panel.escribir('conocimiento-fecha', '12/10/2026');
    panel.escribir('conocimiento-hora', '09:00');
    panel.escribir('descripcion', 'Acceso indebido');

    await panel.enviar();

    expect(panel.cliente.registrar).not.toHaveBeenCalled();
    expect(panel.elemento().textContent).toContain('La fecha y hora no pueden ser futuras.');
  });

  it('registra con la hora de Perú y cierra con el detalle guardado', async () => {
    const { panel, elegirTenant } = await conTenantElegido();
    elegirTenant();
    panel.escribir('conocimiento-fecha', '10/10/2026');
    panel.escribir('conocimiento-hora', '09:00');
    panel.escribir('descripcion', '  Acceso indebido  ');
    panel.escribir('titulares', '120');

    await panel.enviar();

    expect(panel.cliente.registrar).toHaveBeenCalledWith({
      fechaConocimiento: new Date('2026-10-10T14:00:00Z'),
      descripcion: 'Acceso indebido',
      tenantsAfectados: ['t-1'],
      categoriasDatos: [],
      titularesEstimados: 120,
      medidas: null,
    });
    expect(panel.cerrar).toHaveBeenCalledWith({ tipo: 'guardado', incidente: expect.objectContaining({ codigo: 'INC-2026-0001' }) });
  });

  it('un 422 de tenant inexistente queda en el campo y el panel sigue abierto', async () => {
    const { panel, elegirTenant } = await conTenantElegido();
    panel.cliente.registrar.mockRejectedValue(errorDeApi(422, 'TENANT_AFECTADO_INEXISTENTE', 'Un tenant afectado no existe'));
    elegirTenant();
    panel.escribir('conocimiento-fecha', '10/10/2026');
    panel.escribir('conocimiento-hora', '09:00');
    panel.escribir('descripcion', 'Acceso indebido');

    await panel.enviar();

    expect(panel.cerrar).not.toHaveBeenCalled();
    expect(panel.elemento().querySelector('vit-campo-tenants mat-error')?.textContent).toContain('Un tenant afectado no existe');
  });
});
