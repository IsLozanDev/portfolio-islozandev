import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../../testing/catalogos-de-prueba';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL } from '../../../testing/http-de-prueba';
import type { FilaAgenteRespuesta } from '../../models/agente';
import { MENSAJES_AGENTES, MENSAJES_CODIGO_ACTIVACION } from '../../models/mensajes-agentes';
import { ACTUALIZAR_CADA_MS, AgentesListaPage } from './agentes-lista.page';

const URL_AGENTES = `${API_URL}/edge/agentes`;
const URL_CODIGOS = `${API_URL}/edge/codigos-activacion`;
const AHORA = new Date('2027-01-02T15:00:00.000Z');
const TREINTA_MINUTOS_MS = 1_800_000;

const SURCO = { id: 's-surco', empresaId: 'e-1', codigo: 'SUR', nombre: 'Surco' };
const HUANCAYO = { id: 's-huancayo', empresaId: 'e-1', codigo: 'HYO', nombre: 'Huancayo' };
const CAJA: FilaAgenteRespuesta = {
  id: 'a-caja',
  nombre_equipo: 'CAJA-PC',
  sistema_operativo: 'Windows 11',
  version_agente: '0.1.0',
  estado: 'EN_LINEA',
  enrolado_en: '2027-01-02T14:00:00.000Z',
  ultima_conexion_en: '2027-01-02T14:30:00.000Z',
  revocado_en: null,
};
const COCINA: FilaAgenteRespuesta = { ...CAJA, id: 'a-cocina', nombre_equipo: 'COCINA-PC', estado: 'FUERA_DE_LINEA', ultima_conexion_en: null };
const VIEJA: FilaAgenteRespuesta = { ...CAJA, id: 'a-vieja', nombre_equipo: 'VIEJA-PC', estado: 'REVOCADO', revocado_en: '2027-01-01T14:00:00.000Z' };

describe('AgentesListaPage (spec 132)', () => {
  let fixture: ComponentFixture<AgentesListaPage>;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;
  let sesion: DobleSesion;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const panel = () => document.querySelector<HTMLElement>('.vit-panel-lateral');
  const filas = () => [...elemento().querySelectorAll('tr[mat-row]')];
  const textos = () => filas().map((fila) => [...fila.querySelectorAll('td')].slice(0, 5).map((celda) => celda.textContent?.replace(/\s+/g, ' ').trim()));
  const pulsar = async (selector: string, raiz: ParentNode = elemento()) => {
    raiz.querySelector<HTMLButtonElement>(`[data-accion="${selector}"]`)?.click();
    await estable();
  };
  /** Con temporizadores falsos: deja correr las promesas y pinta. */
  const estable = async () => {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
  };
  const responder = async (...agentes: FilaAgenteRespuesta[]) => {
    http.expectOne({ method: 'GET', url: URL_AGENTES }).flush(agentes);
    await estable();
  };
  const enSucursal = (sucursalActual: string) =>
    sesion.contexto.set({ permisos: [], mfaVigente: true, sucursales: [SURCO, HUANCAYO], sucursalActual });
  const avanzar = async (milisegundos: number) => {
    await vi.advanceTimersByTimeAsync(milisegundos);
    await estable();
  };
  const fijarVisibilidad = (visibilidad: DocumentVisibilityState) => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibilidad);

  async function abrir(...agentes: FilaAgenteRespuesta[]): Promise<void> {
    avisos = crearDobleAvisos();
    sesion = new DobleSesion();
    enSucursal(SURCO.id);
    TestBed.configureTestingModule({
      imports: [AgentesListaPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: SesionService, useValue: sesion },
        { provide: AvisosService, useValue: avisos },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AgentesListaPage);
    fixture.detectChanges();
    await estable();
    await responder(...agentes);
  }

  async function generar(codigo = 'K7M2Q9XP'): Promise<void> {
    await pulsar('generar');
    http.expectOne({ method: 'POST', url: URL_CODIGOS }).flush({ codigo, vence_en: new Date(Date.now() + TREINTA_MINUTOS_MS).toISOString() });
    await estable();
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: AHORA });
    fijarVisibilidad('visible');
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    document.querySelectorAll('.cdk-overlay-container').forEach((contenedor) => contenedor.replaceChildren());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('muestra equipo, estado con su tono, sistema, versión y última conexión, y de qué sucursal son', async () => {
    await abrir(CAJA, COCINA, { ...COCINA, id: 'a-4', nombre_equipo: 'BAR-PC', estado: 'SIN_DATOS' }, VIEJA);

    expect(textos().map(([equipo, estado, sistema, version]) => [equipo, estado, sistema, version])).toEqual([
      ['CAJA-PC', 'En línea', 'Windows 11', '0.1.0'],
      ['COCINA-PC', 'Fuera de línea', 'Windows 11', '0.1.0'],
      ['BAR-PC', 'Sin datos', 'Windows 11', '0.1.0'],
      ['VIEJA-PC', 'Revocado', 'Windows 11', '0.1.0'],
    ]);
    expect(textos()[1]?.[4]).toBe(MENSAJES_AGENTES.nuncaConectado);
    const tonos = [...elemento().querySelectorAll('vit-chip-estado span')].map((chip) => chip.className);
    ['bg-chip-exito', 'bg-chip-advertencia', 'bg-chip-neutro', 'bg-chip-neutro'].forEach((tono, indice) => expect(tonos[indice]).toContain(tono));
    expect(elemento().querySelector('[data-subtitulo]')?.textContent).toContain('Equipos de Surco');
  });

  it('se actualiza cada 15 segundos sin vaciar la tabla, solo mientras la pestaña se ve', async () => {
    await abrir(CAJA);
    await avanzar(ACTUALIZAR_CADA_MS);
    expect(textos()[0]?.[0]).toBe('CAJA-PC');
    await responder({ ...CAJA, estado: 'FUERA_DE_LINEA' });
    expect(textos()[0]?.[1]).toBe('Fuera de línea');

    fijarVisibilidad('hidden');
    await avanzar(ACTUALIZAR_CADA_MS * 3);
    http.expectNone(URL_AGENTES);
    fijarVisibilidad('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await responder(CAJA);
    expect(textos()[0]?.[1]).toBe('En línea');
  });

  it('al cambiar de sucursal recarga, y la respuesta de la anterior no se pinta', async () => {
    await abrir(CAJA);
    await avanzar(ACTUALIZAR_CADA_MS);
    const deSurco = http.expectOne(URL_AGENTES);
    enSucursal(HUANCAYO.id);
    fixture.detectChanges();
    await estable();
    await responder(COCINA);
    deSurco.flush([CAJA]);
    await estable();

    expect(textos().map(([equipo]) => equipo)).toEqual(['COCINA-PC']);
    expect(elemento().querySelector('[data-subtitulo]')?.textContent).toContain('Huancayo');
  });

  it('sin agentes ofrece «Generar código»', async () => {
    await abrir();
    expect(elemento().querySelector('vit-estado-vacio')?.textContent).toContain(MENSAJES_AGENTES.sinAgentes);
    expect(elemento().querySelectorAll('[data-accion="generar"]')).toHaveLength(1);
  });

  it('si una actualización falla, conserva la lista con el error y lo quita cuando vuelve', async () => {
    await abrir(CAJA);
    await avanzar(ACTUALIZAR_CADA_MS);
    http.expectOne(URL_AGENTES).flush(null, { status: 503, statusText: 'Service Unavailable' });
    await estable();
    expect(textos()).toHaveLength(1);
    expect(elemento().querySelector('[data-error="api"]')).not.toBeNull();

    await avanzar(ACTUALIZAR_CADA_MS);
    await responder(CAJA);
    expect(elemento().querySelector('[data-error="api"]')).toBeNull();
  });

  it('«Revocar» pide confirmación, avisa y recarga; un revocado no lo ofrece', async () => {
    await abrir(CAJA, VIEJA);
    expect(filas()[1]?.querySelector('[data-accion="revocar"]')).toBeNull();

    await pulsar('revocar');
    http.expectOne({ method: 'POST', url: `${URL_AGENTES}/a-caja/revocar` }).flush(null, { status: 204, statusText: 'No Content' });
    await estable();
    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Revocar CAJA-PC?', texto: MENSAJES_AGENTES.textoRevocar }));
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'CAJA-PC quedó revocado');
    await responder({ ...CAJA, estado: 'REVOCADO' }, VIEJA);
  });

  it('con la API lenta no pide otra lista hasta que llega la anterior', async () => {
    await abrir(CAJA);
    await avanzar(ACTUALIZAR_CADA_MS * 3);
    await responder({ ...CAJA, estado: 'FUERA_DE_LINEA' });
    expect(textos()[0]?.[1]).toBe('Fuera de línea');
  });

  it('no genera códigos hasta tener la lista de la sucursal', async () => {
    await abrir(CAJA);
    enSucursal(HUANCAYO.id);
    fixture.detectChanges();
    await estable();
    const boton = () => elemento().querySelector<HTMLButtonElement>('[data-accion="generar"]');
    expect(boton()?.disabled).toBe(true);
    await responder(COCINA);
    expect(boton()?.disabled).toBe(false);
  });

  it('sin confirmar no revoca', async () => {
    await abrir(CAJA);
    avisos.confirmarDestructiva.mockResolvedValueOnce({ confirmado: false });
    await pulsar('revocar');
    http.expectNone(`${URL_AGENTES}/a-caja/revocar`);
  });

  describe('«Generar código»', () => {
    it('muestra el código, lo que le queda y los pasos; al enrolarse un equipo lo dice', async () => {
      await abrir(CAJA);
      await generar();
      expect(panel()?.querySelector('[data-codigo]')?.textContent).toBe('K7M2Q9XP');
      expect(panel()?.querySelector('[data-vence]')?.textContent).toBe('Vence en 30:00');
      expect(panel()?.querySelectorAll('li')).toHaveLength(MENSAJES_CODIGO_ACTIVACION.listaPasos.length);

      await avanzar(ACTUALIZAR_CADA_MS);
      expect(panel()?.querySelector('[data-vence]')?.textContent).toBe('Vence en 29:45');
      await responder(COCINA, CAJA);
      expect(panel()?.querySelector('[data-estado="enrolado"]')?.textContent).toContain('COCINA-PC quedó enrolado');
      expect(panel()?.querySelector('[data-codigo]')).toBeNull();
    });

    it('al vencer ofrece generar otro', async () => {
      await abrir(CAJA);
      fijarVisibilidad('hidden');
      await generar();
      await avanzar(TREINTA_MINUTOS_MS);
      expect(panel()?.querySelector('[data-estado="vencido"]')?.textContent).toContain(MENSAJES_CODIGO_ACTIVACION.vencido);

      await pulsar('generar-otro', panel() ?? undefined);
      http.expectOne(URL_CODIGOS).flush({ codigo: 'NUEVOCOD', vence_en: new Date(Date.now() + TREINTA_MINUTOS_MS).toISOString() });
      await estable();
      expect(panel()?.querySelector('[data-codigo]')?.textContent).toBe('NUEVOCOD');
    });

    it('con uno sin usar avisa antes que quedará anulado; si no se confirma, no genera otro', async () => {
      await abrir(CAJA);
      await generar();
      await pulsar('cerrar', panel() ?? undefined);
      avisos.confirmar.mockResolvedValueOnce(false);
      await pulsar('generar');
      expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ texto: MENSAJES_AGENTES.textoAnular }));
      http.expectNone(URL_CODIGOS);

      await generar('OTROCODE');
      expect(avisos.confirmar).toHaveBeenCalledTimes(2);
    });

    it('un error de la API se ve en el panel y se puede reintentar', async () => {
      await abrir(CAJA);
      await pulsar('generar');
      http.expectOne(URL_CODIGOS).flush({ codigo: 'SUCURSAL_INACTIVA', mensaje: 'La sucursal está desactivada' }, { status: 422, statusText: 'Unprocessable' });
      await estable();
      expect(panel()?.querySelector('[data-error="api"]')?.textContent).toContain('La sucursal está desactivada');
      expect(panel()?.querySelector('[data-accion="generar-otro"]')).not.toBeNull();
    });
  });
});
