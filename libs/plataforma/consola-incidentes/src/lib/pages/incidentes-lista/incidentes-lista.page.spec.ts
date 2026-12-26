import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { DobleIncidentesCliente, incidenteListado } from '../../../testing/doble-incidentes';
import { MILISEGUNDOS_POR_HORA, MILISEGUNDOS_POR_MINUTO } from '../../models/plazo-incidente';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { IncidentesListaPage } from './incidentes-lista.page';

const AHORA = new Date('2026-10-11T20:00:00Z');
const RUTA_LISTA = '/consola/incidentes';

describe('IncidentesListaPage', () => {
  let harness: RouterTestingHarness;
  let cliente: DobleIncidentesCliente;

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const codigos = () => [...elemento().querySelectorAll('td.mat-column-codigo')].map((celda) => celda.textContent?.trim());
  const chipsPlazo = () => [...elemento().querySelectorAll('vit-chip-plazo-incidente span')] as HTMLElement[];

  async function estable(): Promise<void> {
    await Promise.resolve();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
  }

  async function abrir(ruta = RUTA_LISTA): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'consola/incidentes', component: IncidentesListaPage }]),
        { provide: IncidentesCliente, useValue: cliente },
        { provide: CONFIG_AUTH, useValue: { apiUrl: 'https://api.test/v1', rutas: { prohibido: '/403' } } },
      ],
    });
    harness = await RouterTestingHarness.create(ruta);
    await estable();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(AHORA);
    cliente = new DobleIncidentesCliente();
  });

  afterEach(() => vi.useRealTimers());

  it('por defecto muestra los activos: abiertos por vencimiento y después los borradores', async () => {
    cliente.listarActivos.mockResolvedValue([
      incidenteListado({ id: 'b', codigo: 'INC-2026-0003', estado: 'BORRADOR', venceEn: null }),
      incidenteListado({ id: 'tarde', codigo: 'INC-2026-0002', venceEn: new Date(AHORA.getTime() + 30 * MILISEGUNDOS_POR_HORA) }),
      incidenteListado({ id: 'antes', codigo: 'INC-2026-0001', venceEn: new Date(AHORA.getTime() + 5 * MILISEGUNDOS_POR_HORA) }),
    ]);

    await abrir();

    expect(cliente.listar).not.toHaveBeenCalled();
    expect(codigos()).toEqual(['INC-2026-0001', 'INC-2026-0002', 'INC-2026-0003']);
    expect(chipsPlazo().map((chip) => chip.textContent?.trim())).toEqual(['Quedan 5 h', 'Quedan 30 h', 'Sin plazo']);
  });

  it('el chip cambia de texto y de tono al cruzar las 8 h sin recargar', async () => {
    cliente.listarActivos.mockResolvedValue([incidenteListado({ venceEn: new Date(AHORA.getTime() + 8 * MILISEGUNDOS_POR_HORA + MILISEGUNDOS_POR_MINUTO) })]);
    await abrir();
    expect([chipsPlazo()[0].textContent?.trim(), chipsPlazo()[0].className]).toEqual(['Quedan 9 h', expect.stringContaining('bg-chip-advertencia')]);

    vi.advanceTimersByTime(MILISEGUNDOS_POR_MINUTO);
    await estable();

    expect([chipsPlazo()[0].textContent?.trim(), chipsPlazo()[0].className]).toEqual(['Quedan 8 h', expect.stringContaining('bg-contenedor-error')]);
    expect(cliente.listarActivos).toHaveBeenCalledTimes(1);
  });

  it('con un estado en la URL pagina en la API', async () => {
    cliente.listar.mockResolvedValue({ items: [incidenteListado({ estado: 'CERRADO', codigo: 'INC-2026-0009' })], total: 41 });

    await abrir(`${RUTA_LISTA}?estado=CERRADO&pagina=3`);

    expect(cliente.listar).toHaveBeenCalledWith({ estado: 'CERRADO', pagina: 3, tamano: 20 });
    expect(codigos()).toEqual(['INC-2026-0009']);
    expect(chipsPlazo()).toEqual([]);
  });

  it('«Todos» lista sin estado y la vista de activos pagina en el navegador', async () => {
    cliente.listarActivos.mockResolvedValue(Array.from({ length: 25 }, (_, indice) => incidenteListado({ id: `i-${indice}`, codigo: `INC-2026-${String(indice).padStart(4, '0')}` })));
    await abrir(`${RUTA_LISTA}?pagina=2`);
    expect(codigos()).toHaveLength(5);

    await TestBed.inject(Router).navigateByUrl(`${RUTA_LISTA}?estado=TODOS`);
    await estable();
    expect(cliente.listar).toHaveBeenLastCalledWith({ estado: null, pagina: 1, tamano: 20 });
  });

  it('si la API falla muestra el mensaje y la tabla vacía', async () => {
    cliente.listarActivos.mockRejectedValue(new Error('caída'));

    await abrir();

    expect(elemento().querySelector('[role="alert"]')?.textContent).toContain('No se pudo completar la acción');
    expect(elemento().textContent).toContain('No hay incidentes con este filtro');
  });
});
