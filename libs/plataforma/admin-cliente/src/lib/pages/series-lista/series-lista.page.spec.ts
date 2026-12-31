import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../../testing/catalogos-de-prueba';
import { estable } from '../../../testing/estable';
import { API_URL } from '../../../testing/http-de-prueba';
import {
  EMPRESA_ANDINA,
  EMPRESA_SABORES,
  F001,
  filaDetalleSerie,
  filaSerie,
  KARDEX_DE_EMPRESA,
  SUCURSAL_CAYMA,
  SUCURSAL_YANAHUARA,
  TICKET_A,
  URL_EMPRESAS,
  URL_SERIES,
  urlSucursalesDe,
} from '../../../testing/series-de-prueba';
import { MENSAJES_SERIES } from '../../models/mensajes-series';
import type { FiltroListaSeries } from '../../utils/filtro-series';
import { SeriesListaPage } from './series-lista.page';

const B002 = filaSerie();
/** Sin la columna de acciones. */
const COLUMNAS_DE_DATOS = 8;

describe('SeriesListaPage (spec 60)', () => {
  let fixture: ComponentFixture<SeriesListaPage>;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const filas = () => [...elemento().querySelectorAll('tr[mat-row]')].map((fila) => [...fila.querySelectorAll('td')].slice(0, COLUMNAS_DE_DATOS).map((celda) => celda.textContent?.replace(/\s+/g, ' ').trim()));
  const codigos = () => filas().map((fila) => fila[0]);
  const pagina = () => fixture.componentInstance as unknown as { actualizarFiltro(cambios: Partial<FiltroListaSeries>): void; filtro(): FiltroListaSeries };
  const pedidosDeSeries = () => http.match((pedido) => pedido.method === 'GET' && pedido.url === URL_SERIES);
  const responderSucursales = (empresaId: string, sucursales: object[]) =>
    http.expectOne((pedido) => pedido.url === urlSucursalesDe(empresaId)).flush({ items: sucursales, total: sucursales.length });
  const filtrar = async (cambios: Partial<FiltroListaSeries>) => {
    pagina().actualizarFiltro(cambios);
    await estable(fixture);
  };
  const responder = async (pedido: TestRequest, series: object[]) => {
    pedido.flush(series);
    await estable(fixture);
  };

  /** Como en el canvas, la lista abre con la primera empresa elegida. */
  async function abrir(series: object[] = [B002, F001, TICKET_A, KARDEX_DE_EMPRESA]): Promise<void> {
    avisos = crearDobleAvisos();
    TestBed.configureTestingModule({
      imports: [SeriesListaPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: AvisosService, useValue: avisos },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SeriesListaPage);
    await fixture.whenStable();
    http.expectOne((pedido) => pedido.url === URL_EMPRESAS).flush({ items: [EMPRESA_SABORES, EMPRESA_ANDINA], total: 2 });
    await estable(fixture);
    responderSucursales(EMPRESA_SABORES.id, [SUCURSAL_CAYMA, SUCURSAL_YANAHUARA]);
    const [pedido] = pedidosDeSeries();
    expect(pedido.request.params.toString()).toBe('empresa_id=e-sabores');
    await responder(pedido, series);
  }

  afterEach(() => {
    http.verify();
    document.querySelectorAll('.cdk-overlay-container').forEach((contenedor) => contenedor.replaceChildren());
  });

  const accion = (codigo: string, nombre: string) =>
    [...elemento().querySelectorAll<HTMLElement>('tr[mat-row]')]
      .find((fila) => fila.querySelector('td')?.textContent?.trim() === codigo)
      ?.querySelector<HTMLButtonElement>(`[data-accion="${nombre}"]`) ?? null;

  it('los filtros siguen el canvas: Empresa y Sucursal en una fila; Grupo, Tipo, Estado y Buscar serie en otra; sin «Limpiar»', async () => {
    await abrir();

    const filasDeFiltros = [...elemento().querySelectorAll('[role="search"] > div')].map((fila) =>
      [...fila.querySelectorAll('[data-filtro]')].map((campo) => campo.getAttribute('data-filtro')),
    );
    expect(filasDeFiltros).toEqual([
      ['empresa', 'sucursal'],
      ['grupo', 'tipo', 'estado', 'texto'],
    ]);
    expect(elemento().querySelector('[data-filtro="empresa"]')?.textContent).toContain('Sabores SAC');
    expect(elemento().querySelector('[data-filtro="sucursal"]')?.textContent).toContain('Todas');
    expect(elemento().querySelector('[data-filtro="grupo"]')?.textContent).toContain('Todos');
    expect(elemento().textContent).not.toContain('Limpiar');
  });

  it('muestra serie, tipo, ámbito con nombres, dígitos, reinicio, último número, siguiente y estado', async () => {
    await abrir();

    expect(filas()).toEqual([
      ['B002', 'Boleta', 'Sabores SACCayma', '8', 'Nunca', '124', 'B002-00000125', 'Activa'],
      ['F001', 'Factura', 'Sabores SACCayma', '8', 'Nunca', '80', 'F001-00000081', 'Activa'],
      ['A', 'Ticket', 'Sabores SACCayma · CAJA1 · Caja 1', '3', 'Diario', '342', 'A-343', 'Inactiva'],
      ['K', 'Kárdex', 'Sabores SAC', '6', 'Nunca', '0', 'K-000001', 'Activa'],
    ]);
  });

  it('SP-13: muestra las series de pedidos y de compras, y filtra por ellas', async () => {
    const pedidos = filaSerie({ ...B002, id: 's-p001', tipo: 'PEDIDO', serie: 'P001', digitos: 4, reinicio: 'DIARIO', ultimo_numero: 7, siguiente_formateado: 'P001-0008' });
    const compras = filaSerie({ ...B002, id: 's-c001', tipo: 'ORDEN_COMPRA', serie: 'C001', digitos: 4, ultimo_numero: 3, siguiente_formateado: 'C001-0004' });
    await abrir([pedidos, compras]);
    expect(filas().map(([serie, tipo]) => [serie, tipo])).toEqual([
      ['P001', 'Pedido'],
      ['C001', 'Orden de compra'],
    ]);

    await filtrar({ tipo: 'PEDIDO' });
    const [pedido] = pedidosDeSeries();
    expect(pedido.request.params.get('tipo')).toBe('PEDIDO');
    await responder(pedido, [pedidos]);
  });

  it('el chip de estado usa el tono exito para activa y neutro para inactiva', async () => {
    await abrir([B002, TICKET_A]);

    const clases = [...elemento().querySelectorAll('vit-chip-estado span')].map((chip) => chip.className);
    expect(clases[0]).toContain('bg-chip-exito');
    expect(clases[1]).toContain('bg-chip-neutro');
  });

  it('sucursal, tipo y estado viajan como parámetros a la API junto con la empresa', async () => {
    await abrir();

    await filtrar({ sucursalId: SUCURSAL_CAYMA.id });
    await responder(pedidosDeSeries()[0], [B002]);
    await filtrar({ tipo: 'BOLETA' });
    await responder(pedidosDeSeries()[0], [B002]);
    await filtrar({ estado: 'INACTIVA' });
    const [pedido] = pedidosDeSeries();

    expect(pedido.request.params.toString()).toBe('empresa_id=e-sabores&sucursal_id=s-cayma&tipo=BOLETA&activa=false');
    await responder(pedido, []);
  });

  it('otra empresa limpia la sucursal y pide sus sucursales; «Todas» deshabilita el filtro de sucursal', async () => {
    await abrir();
    await filtrar({ sucursalId: SUCURSAL_CAYMA.id });
    await responder(pedidosDeSeries()[0], [B002]);

    await filtrar({ empresaId: EMPRESA_ANDINA.id });
    responderSucursales(EMPRESA_ANDINA.id, []);
    const [otraEmpresa] = pedidosDeSeries();
    expect(otraEmpresa.request.params.toString()).toBe('empresa_id=e-andina');
    await responder(otraEmpresa, []);
    expect(pagina().filtro().sucursalId).toBeNull();

    await filtrar({ empresaId: null });
    const [todas] = pedidosDeSeries();
    expect(todas.request.params.keys()).toEqual([]);
    await responder(todas, [B002]);
    expect(elemento().querySelector('[data-filtro="sucursal"]')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('grupo y texto filtran en el navegador, sin volver a la API', async () => {
    await abrir();

    await filtrar({ grupo: 'COMPROBANTES' });
    expect(codigos()).toEqual(['B002', 'F001']);

    await filtrar({ grupo: 'OTROS' });
    expect(codigos()).toEqual(['A', 'K']);

    await filtrar({ grupo: null, texto: ' b0 ' });
    expect(codigos()).toEqual(['B002']);
    expect(pedidosDeSeries()).toEqual([]);
  });

  it('elegir un tipo fija su grupo', async () => {
    await abrir();
    await filtrar({ grupo: 'COMPROBANTES' });

    await filtrar({ tipo: 'TICKET' });
    await responder(pedidosDeSeries()[0], [TICKET_A]);

    expect(pagina().filtro()).toMatchObject({ grupo: 'OTROS', tipo: 'TICKET' });
    expect(elemento().querySelector('[data-filtro="grupo"]')?.textContent).toContain('Otros');
    expect(codigos()).toEqual(['A']);
  });

  it('sin series en la empresa se ve «Aún no hay series»; con filtros y sin resultados, «Ninguna serie coincide»', async () => {
    await abrir([]);
    expect(elemento().querySelector('vit-estado-vacio')?.textContent).toContain(MENSAJES_SERIES.sinSeries);
    expect(elemento().querySelector('vit-tabla')).toBeNull();

    await filtrar({ estado: 'ACTIVA' });
    await responder(pedidosDeSeries()[0], []);

    expect(elemento().querySelector('vit-tabla vit-estado-vacio')?.textContent).toContain(MENSAJES_SERIES.sinCoincidencias);
  });

  it('un error de la API se muestra como alerta', async () => {
    await abrir();

    await filtrar({ estado: 'ACTIVA' });
    pedidosDeSeries()[0].flush({ codigo: 'MFA_REQUERIDA', mensaje: 'Confirma tu identidad' }, { status: 401, statusText: 'Unauthorized' });
    await estable(fixture);

    expect(elemento().querySelector('[data-error="api"]')?.textContent).toContain('Confirma tu identidad');
  });

  it('«Inactivar» en la fila pide confirmación, envía el PUT y actualiza la fila sin recargar', async () => {
    await abrir([B002]);

    accion('B002', 'inactivar')?.click();
    await estable(fixture);
    http.expectOne({ method: 'PUT', url: `${URL_SERIES}/serie-b002/estado` }).flush({ id: 'serie-b002', activa: false, modificado_en: '2026-11-28T10:00:00.000Z', cambiado: true });
    await estable(fixture);

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Inactivar la serie B002?' }));
    expect(filas()[0].at(-1)).toBe('Inactiva');
    expect(accion('B002', 'activar')).not.toBeNull();
    expect(pedidosDeSeries()).toEqual([]);
  });

  it('«Activar» en la fila no pide confirmación', async () => {
    await abrir([TICKET_A]);

    accion('A', 'activar')?.click();
    await estable(fixture);
    http.expectOne(`${URL_SERIES}/serie-a/estado`).flush({ id: 'serie-a', activa: true, modificado_en: '2026-11-28T10:00:00.000Z', cambiado: true });
    await estable(fixture);

    expect(avisos.confirmarDestructiva).not.toHaveBeenCalled();
    expect(filas()[0].at(-1)).toBe('Activa');
  });

  it('un 403 al cambiar el estado avisa y la fila no cambia', async () => {
    await abrir([B002]);

    accion('B002', 'inactivar')?.click();
    await estable(fixture);
    http.expectOne(`${URL_SERIES}/serie-b002/estado`).flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'x' }, { status: 403, statusText: 'Forbidden' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'No tienes alcance sobre la sucursal de esta serie');
    expect(filas()[0].at(-1)).toBe('Activa');
  });

  it('«Ver» abre el detalle en el panel lateral y un cambio de estado ahí actualiza la fila', async () => {
    await abrir([B002]);

    accion('B002', 'ver')?.click();
    await estable(fixture);
    http.expectOne(`${URL_SERIES}/serie-b002`).flush(filaDetalleSerie());
    await estable(fixture);
    const panel = () => document.querySelector<HTMLElement>('.vit-panel-lateral');
    expect(panel()?.textContent).toContain('B002 · Boleta');

    panel()?.querySelector<HTMLButtonElement>('[data-accion="inactivar"]')?.click();
    await estable(fixture);
    http.expectOne(`${URL_SERIES}/serie-b002/estado`).flush({ id: 'serie-b002', activa: false, modificado_en: '2026-11-28T10:00:00.000Z', cambiado: true });
    await estable(fixture);

    expect(filas()[0].at(-1)).toBe('Inactiva');
  });

  it('si al cambiar el estado la serie ya no existe, la lista recarga', async () => {
    await abrir([B002]);

    accion('B002', 'inactivar')?.click();
    await estable(fixture);
    http.expectOne(`${URL_SERIES}/serie-b002/estado`).flush({ codigo: 'SERIE_NO_ENCONTRADA', mensaje: 'x' }, { status: 404, statusText: 'Not Found' });
    await estable(fixture);

    await responder(pedidosDeSeries()[0], []);
    expect(avisos.toast).toHaveBeenCalledWith('error', 'La serie ya no existe');
  });

  it('«Nueva serie» abre el alta en el panel lateral con la empresa del filtro', async () => {
    await abrir();

    elemento().querySelector<HTMLButtonElement>('[data-accion="nueva"]')?.click();
    await estable(fixture);
    http.expectOne((pedido) => pedido.url === urlSucursalesDe(EMPRESA_SABORES.id)).flush({ items: [SUCURSAL_CAYMA], total: 1 });
    http.expectOne((pedido) => pedido.url === `${API_URL}/org/unidades`).flush({ items: [], total: 0 });
    await estable(fixture);

    const panel = document.querySelector<HTMLElement>('.vit-panel-lateral');
    expect(panel?.querySelector('h2')?.textContent).toContain('Nueva serie');
    expect(panel?.querySelector('[data-campo="empresa"]')?.textContent).toContain('Sabores SAC');
  });

  it('sin series, el estado vacío ofrece «Nueva serie»', async () => {
    await abrir([]);

    expect(elemento().querySelector('vit-estado-vacio [data-accion="nueva-vacio"]')?.textContent).toContain('Nueva serie');
  });
});
