import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { DobleArcoCliente, solicitudListada } from '../../../testing/doble-arco';
import { DobleSesion } from '../../../testing/doble-sesion';
import { PERMISOS_ARCO_UI } from '../../models/permisos-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { ArcoBandejaPage } from './arco-bandeja.page';

const RUTA_BANDEJA = '/admin/arco';

describe('ArcoBandejaPage (spec 67)', () => {
  let harness: RouterTestingHarness;
  let cliente: DobleArcoCliente;
  let sesion: DobleSesion;

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const textos = (selector: string) => [...elemento().querySelectorAll(selector)].map((nodo) => nodo.textContent?.trim());

  async function estable(): Promise<void> {
    await Promise.resolve();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
  }

  async function abrir(ruta = RUTA_BANDEJA): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'admin/arco', component: ArcoBandejaPage }]),
        { provide: ArcoCliente, useValue: cliente },
        { provide: SesionService, useValue: sesion },
        { provide: CONFIG_AUTH, useValue: { apiUrl: 'https://api.test/v1', rutas: { prohibido: '/403' } } },
      ],
    });
    harness = await RouterTestingHarness.create(ruta);
    await estable();
  }

  beforeEach(() => {
    cliente = new DobleArcoCliente();
    sesion = new DobleSesion().conPermisos(PERMISOS_ARCO_UI.atender, PERMISOS_ARCO_UI.registrar);
  });

  it('por defecto pide las abiertas y muestra número, titular con documento, chip de plazo y vencimiento', async () => {
    cliente.listar.mockResolvedValue({
      items: [
        solicitudListada({ derecho: 'RECTIFICACION', numero: 'ARCO-2026-00002', plazo_dias_habiles: 10, dias_habiles_restantes: 2, vence_en: '2026-10-23', prorrogada: true }),
        solicitudListada(),
      ],
      total: 2,
    });

    await abrir();

    expect(cliente.listar).toHaveBeenCalledWith({ estado: undefined, derecho: undefined, soloAbiertas: true, soloVencidas: false, pagina: 1, tamano: 20 });
    expect(textos('td.mat-column-numero')).toEqual(['ARCO-2026-00002', 'ARCO-2026-00001']);
    expect(textos('td.mat-column-titular')).toEqual(['Juana Quispe · DNI 45678912', 'Juana Quispe · DNI 45678912']);
    expect(textos('td.mat-column-venceEn')).toEqual(['23/10/2026', '04/11/2026']);
    expect(textos('[data-chip="plazo"]')).toEqual(['Quedan 2 días hábiles', 'Quedan 20 días hábiles']);
    expect(textos('[data-chip="prorrogada"]')).toEqual(['Prorrogada']);
  });

  it('filtrar por estado, derecho y vencidas va a la URL y vuelve a pedir desde la primera página', async () => {
    await abrir(`${RUTA_BANDEJA}?pagina=2`);
    const router = TestBed.inject(Router);

    (elemento().querySelector('[data-campo="vencidas"] input') as HTMLInputElement).click();
    await estable();

    expect(router.url).toBe(`${RUTA_BANDEJA}?vencidas=true`);
    expect(cliente.listar).toHaveBeenLastCalledWith({ estado: undefined, derecho: undefined, soloAbiertas: true, soloVencidas: true, pagina: 1, tamano: 20 });

    await router.navigateByUrl(`${RUTA_BANDEJA}?estado=RESPONDIDA&derecho=ACCESO`);
    await estable();
    expect(cliente.listar).toHaveBeenLastCalledWith({ estado: 'RESPONDIDA', derecho: 'ACCESO', soloAbiertas: false, soloVencidas: false, pagina: 1, tamano: 20 });
  });

  it('una respondida en plazo lleva «En plazo»; sin solicitudes, el estado vacío', async () => {
    cliente.listar.mockResolvedValueOnce({ items: [solicitudListada({ estado: 'RESPONDIDA', dias_habiles_restantes: null, respondida_en: '2026-10-21' })], total: 1 });
    await abrir(`${RUTA_BANDEJA}?estado=RESPONDIDA`);
    expect(textos('[data-chip="plazo"]')).toEqual(['En plazo']);

    await TestBed.inject(Router).navigateByUrl(`${RUTA_BANDEJA}?estado=CERRADA`);
    await estable();
    expect(elemento().textContent).toContain('No hay solicitudes con este filtro');
  });

  it('«Registrar solicitud» solo con plat.arco.registrar', async () => {
    sesion.conPermisos(PERMISOS_ARCO_UI.atender);
    await abrir();
    expect(elemento().querySelector('[data-accion="registrar"]')).toBeNull();
  });

  it('con plat.arco.registrar el botón lleva a nueva', async () => {
    await abrir();
    expect(elemento().querySelector('[data-accion="registrar"]')?.getAttribute('href')).toBe(`${RUTA_BANDEJA}/nueva`);
  });

  it('«Cumplimiento» lleva a la página del cumplimiento mensual (spec 67b)', async () => {
    sesion.conPermisos(PERMISOS_ARCO_UI.atender);
    await abrir();
    expect(elemento().querySelector('[data-accion="cumplimiento"]')?.getAttribute('href')).toBe(`${RUTA_BANDEJA}/cumplimiento`);
  });

  it('un error de la API se muestra arriba de la tabla', async () => {
    cliente.listar.mockRejectedValue(new Error('caída'));
    await abrir();
    expect(textos('[role="alert"]')).toEqual(['No se pudo completar la acción. Inténtelo de nuevo.']);
  });
});
