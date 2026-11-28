import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../../testing/catalogos-de-prueba';
import { estable } from '../../../testing/estable';
import { API_URL } from '../../../testing/http-de-prueba';
import { filaDetalleSerie, filaSerie, URL_SERIES } from '../../../testing/series-de-prueba';
import { filaASerie, type EstadoSerie } from '../../models/serie';
import { formatearFechaHora } from '../../utils/formato';
import { SerieDetalleComponent, type DatosDetalleSerie } from './serie-detalle.component';

const TICKET = filaDetalleSerie({
  id: 'serie-a',
  unidad_id: 'u-caja',
  unidad_nombre: 'CAJA1 · Caja 1',
  tipo: 'TICKET',
  serie: 'A',
  digitos: 3,
  reinicio: 'DIARIO',
  ultimo_numero: 342,
  periodo: '2026-11-28',
  siguiente_formateado: 'A-343',
  creado_en: '2026-11-27T15:00:00.000Z',
  modificado_en: '2026-11-28T10:30:00.000Z',
});
const URL_TICKET = `${URL_SERIES}/serie-a`;

describe('SerieDetalleComponent (spec 60)', () => {
  let fixture: ComponentFixture<SerieDetalleComponent>;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;
  let cerrar: ReturnType<typeof vi.fn>;
  let alCambiarEstado: ReturnType<typeof vi.fn<(estado: EstadoSerie) => void>>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const seccion = (nombre: string) =>
    [...(elemento().querySelector(`[data-seccion="${nombre}"]`)?.children ?? [])].map((celda) => celda.textContent?.trim()).join(' ');
  const accion = (nombre: string) => elemento().querySelector<HTMLButtonElement>(`[data-accion="${nombre}"]`);

  async function abrir(): Promise<void> {
    avisos = crearDobleAvisos();
    cerrar = vi.fn();
    alCambiarEstado = vi.fn<(estado: EstadoSerie) => void>();
    const datos: DatosDetalleSerie = { serie: filaASerie(filaSerie({ id: 'serie-a', tipo: 'TICKET', serie: 'A' })), alCambiarEstado };
    TestBed.configureTestingModule({
      imports: [SerieDetalleComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: AvisosService, useValue: avisos },
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SerieDetalleComponent);
    await fixture.whenStable();
  }

  afterEach(() => http.verify());

  it('muestra ámbito, configuración, periodo, último número, siguiente, estado, creado y modificado en hora de Perú', async () => {
    await abrir();
    http.expectOne(URL_TICKET).flush(TICKET);
    await estable(fixture);

    expect(elemento().querySelector('h2')?.textContent).toContain('A · Ticket');
    expect(seccion('ambito')).toBe('Empresa Sabores SAC Sucursal Cayma Unidad CAJA1 · Caja 1');
    expect(seccion('configuracion')).toBe('Dígitos 3 Reinicio Diario Periodo 2026-11-28');
    expect(seccion('numeracion')).toBe('Último número 342 Siguiente A-343');
    const enPeru = (instante: string) => formatearFechaHora(new Date(instante));
    expect(seccion('auditoria')).toBe(`Creado ${enPeru('2026-11-27T15:00:00.000Z')} Modificado ${enPeru('2026-11-28T10:30:00.000Z')}`);
    expect(enPeru('2026-11-27T15:00:00.000Z')).toMatch(/^27\/11\/26, 10:00/);
    expect(elemento().querySelector('[data-estado]')?.textContent?.trim()).toBe('Activa');
  });

  it('inactivar desde el panel actualiza el chip y avisa a la lista', async () => {
    await abrir();
    http.expectOne(URL_TICKET).flush(TICKET);
    await estable(fixture);

    accion('inactivar')?.click();
    await estable(fixture);
    http.expectOne({ method: 'PUT', url: `${URL_TICKET}/estado` }).flush({ id: 'serie-a', activa: false, modificado_en: '2026-11-28T11:00:00.000Z', cambiado: true });
    await estable(fixture);

    expect(avisos.confirmarDestructiva).toHaveBeenCalled();
    expect(elemento().querySelector('[data-estado]')?.textContent?.trim()).toBe('Inactiva');
    expect(accion('activar')).not.toBeNull();
    expect(alCambiarEstado).toHaveBeenCalledWith({ id: 'serie-a', activa: false, modificadoEn: '2026-11-28T11:00:00.000Z', cambiado: true });
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('un 404 al cargar avisa que la serie ya no existe y cierra para que la lista recargue', async () => {
    await abrir();
    http.expectOne(URL_TICKET).flush({ codigo: 'SERIE_NO_ENCONTRADA', mensaje: 'La serie no existe' }, { status: 404, statusText: 'Not Found' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'La serie ya no existe');
    expect(cerrar).toHaveBeenCalledWith('no-existe');
  });

  it('un 403 al inactivar avisa y deja el estado como estaba', async () => {
    await abrir();
    http.expectOne(URL_TICKET).flush(TICKET);
    await estable(fixture);

    accion('inactivar')?.click();
    await estable(fixture);
    http.expectOne(`${URL_TICKET}/estado`).flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'x' }, { status: 403, statusText: 'Forbidden' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'No tienes alcance sobre la sucursal de esta serie');
    expect(elemento().querySelector('[data-estado]')?.textContent?.trim()).toBe('Activa');
    expect(alCambiarEstado).not.toHaveBeenCalled();
  });
});
