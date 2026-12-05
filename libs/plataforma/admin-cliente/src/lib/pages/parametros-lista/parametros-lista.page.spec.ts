import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { PanelLateralService, type ValorFiltros } from '@vitrina/shared/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { DobleSesion } from '../../../testing/doble-sesion';
import { estable } from '../../../testing/estable';
import { API_URL } from '../../../testing/http-de-prueba';
import { CODIGO_DIAS_GRACIA, CODIGO_SABADO_HABIL, EMPRESA_SABORES, RESPUESTA_SABADO_HABIL, SUCURSAL_CAYMA } from '../../../testing/parametros-de-prueba';
import type { DatosParametroPanel } from '../../components/parametro-panel/parametro-panel.component';
import { MENSAJES_PARAMETROS } from '../../models/mensajes-parametros';
import type { ParametroRespuesta } from '../../models/parametro';
import { PERMISOS_PARAMETROS } from '../../models/permisos-parametros';
import { ParametrosListaPage } from './parametros-lista.page';

const URL_PARAMETROS = `${API_URL}/cfg/parametros`;
/** Sin la columna de acciones. */
const COLUMNAS_DE_DATOS = 4;

const RESPUESTA_DIAS_GRACIA: ParametroRespuesta = {
  codigo: CODIGO_DIAS_GRACIA,
  producto_codigo: 'PLAT',
  descripcion: 'Días tras el vencimiento antes de suspender el tenant',
  tipo: 'NUMERO',
  alcance_maximo: 'TENANT',
  valor_defecto: 5,
  esquema: null,
  obsoleto: false,
  editable: false,
  efectivo: { valor: 5, origen: 'DEFECTO' },
};
const RESPUESTA_RETIRADO: ParametroRespuesta = {
  ...RESPUESTA_SABADO_HABIL,
  codigo: 'rest.caja.propina_sugerida',
  producto_codigo: 'REST',
  descripcion: 'Propina sugerida en caja',
  obsoleto: true,
  efectivo: { valor: false, origen: 'TENANT' },
};

describe('ParametrosListaPage (spec 61)', () => {
  let fixture: ComponentFixture<ParametrosListaPage>;
  let http: HttpTestingController;
  let sesion: DobleSesion;
  let abrirPanel: ReturnType<typeof vi.fn>;
  let resultadoDelPanel: string | undefined;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = (nodo: Element | null | undefined) => nodo?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const encabezados = () => [...elemento().querySelectorAll('th')].slice(0, COLUMNAS_DE_DATOS).map(texto);
  const filasDeTabla = () => [...elemento().querySelectorAll('tr[mat-row]')];
  const filas = () => filasDeTabla().map((fila) => [...fila.querySelectorAll('td')].slice(0, COLUMNAS_DE_DATOS).map(texto));
  const filaDe = (codigo: string) => filasDeTabla().find((fila) => texto(fila).includes(codigo));
  const acciones = () => filasDeTabla().map((fila) => fila.querySelector('[data-accion]')?.getAttribute('data-accion'));
  const pagina = () => fixture.componentInstance as unknown as { filtrar(valor: ValorFiltros): void; mostrarRetirados(mostrar: boolean): void };
  const pedidos = () => http.match((pedido) => pedido.method === 'GET' && pedido.url === URL_PARAMETROS);
  const responder = async (pedido: TestRequest, parametros: ParametroRespuesta[]) => {
    pedido.flush(parametros);
    await estable(fixture);
  };

  function conSucursalDeSesion(): void {
    sesion.contexto.set({
      permisos: sesion.contexto()?.permisos ?? [],
      mfaVigente: false,
      sucursales: [{ id: SUCURSAL_CAYMA, empresaId: EMPRESA_SABORES, codigo: 'CAYMA', nombre: 'Cayma' }],
      sucursalActual: SUCURSAL_CAYMA,
    });
  }

  async function montar(): Promise<void> {
    TestBed.configureTestingModule({
      imports: [ParametrosListaPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: SesionService, useValue: sesion },
        { provide: PanelLateralService, useValue: { abrir: abrirPanel } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ParametrosListaPage);
    await fixture.whenStable();
  }

  async function abrir(parametros: ParametroRespuesta[] = [RESPUESTA_SABADO_HABIL, RESPUESTA_DIAS_GRACIA]): Promise<void> {
    await montar();
    const [pedido] = pedidos();
    expect(pedido.request.params.toString()).toBe('');
    await responder(pedido, parametros);
  }

  beforeEach(() => {
    sesion = new DobleSesion().conPermisos(PERMISOS_PARAMETROS.leer, PERMISOS_PARAMETROS.editar);
    conSucursalDeSesion();
    resultadoDelPanel = undefined;
    abrirPanel = vi.fn(() => ({ afterClosed: () => of(resultadoDelPanel) }));
  });

  afterEach(() => http.verify());

  it('muestra descripción con el código debajo, tipo, «Se configura hasta» y el efectivo con su chip de origen', async () => {
    await abrir();

    expect(encabezados()).toEqual(['Parámetro', 'Tipo', 'Se configura hasta', 'Efectivo en Cayma']);
    expect(filas()).toEqual([
      [`El sábado cuenta como día hábil${CODIGO_SABADO_HABIL}`, 'Sí / No', 'Sucursal', 'SíSucursal'],
      [`Días tras el vencimiento antes de suspender el tenantlockSolo lectura${CODIGO_DIAS_GRACIA}`, 'Número', 'Tenant', '5Por defecto'],
    ]);
  });

  it('el chip de origen usa el tono exito para Sucursal y neutro para Por defecto', async () => {
    await abrir();

    const clases = [...elemento().querySelectorAll('[data-chip="origen"] span')].map((chip) => chip.className);
    expect(clases[0]).toContain('bg-chip-exito');
    expect(clases[1]).toContain('bg-chip-neutro');
  });

  it('sin sucursal en la sesión el encabezado dice «Efectivo»', async () => {
    sesion.conPermisos(PERMISOS_PARAMETROS.leer);
    await abrir();

    expect(encabezados()[3]).toBe('Efectivo');
  });

  it('mientras carga muestra vit-cargando', async () => {
    await montar();

    expect(elemento().querySelector('vit-cargando')).not.toBeNull();
    await responder(pedidos()[0], [RESPUESTA_SABADO_HABIL]);
    expect(elemento().querySelector('vit-cargando')).toBeNull();
  });

  it('producto, texto y «Mostrar retirados» viajan a la API como producto, q y obsoletos', async () => {
    await abrir();

    pagina().filtrar({ busqueda: ' sabado ', producto: 'PLAT' });
    await estable(fixture);
    const [conProductoYTexto] = pedidos();
    expect(conProductoYTexto.request.params.toString()).toBe('producto=PLAT&q=sabado');
    await responder(conProductoYTexto, [RESPUESTA_SABADO_HABIL]);

    elemento().querySelector<HTMLInputElement>('[data-filtro="retirados"] input')?.click();
    await estable(fixture);
    const [conRetirados] = pedidos();
    expect(conRetirados.request.params.toString()).toBe('producto=PLAT&q=sabado&obsoletos=true');
    await responder(conRetirados, [RESPUESTA_SABADO_HABIL]);
  });

  it('el filtro de producto ofrece los productos presentes, con «Plataforma» para PLAT, y los conserva al filtrar', async () => {
    await abrir([RESPUESTA_SABADO_HABIL, RESPUESTA_RETIRADO]);
    const opciones = () => (fixture.componentInstance as unknown as { filtrosDeSeleccion(): { opciones: object[] }[] }).filtrosDeSeleccion()[0].opciones;

    expect(opciones()).toEqual([
      { valor: 'PLAT', etiqueta: 'Plataforma' },
      { valor: 'REST', etiqueta: 'REST' },
    ]);

    pagina().filtrar({ busqueda: '', producto: 'PLAT' });
    await estable(fixture);
    await responder(pedidos()[0], [RESPUESTA_SABADO_HABIL]);
    expect(opciones()).toHaveLength(2);
  });

  it('un retirado lleva el chip «Retirado» en tono advertencia y un no editable el chip «Solo lectura» con candado', async () => {
    await abrir([RESPUESTA_SABADO_HABIL, RESPUESTA_DIAS_GRACIA, RESPUESTA_RETIRADO]);

    const retirado = filaDe(RESPUESTA_RETIRADO.codigo)?.querySelector('[data-chip="retirado"]');
    expect(texto(retirado)).toBe('Retirado');
    expect(retirado?.querySelector('span')?.className).toContain('bg-chip-advertencia');
    const soloLectura = filaDe(CODIGO_DIAS_GRACIA)?.querySelector('[data-chip="solo-lectura"]');
    expect(texto(soloLectura)).toBe('lockSolo lectura');
    expect(filaDe(CODIGO_SABADO_HABIL)?.querySelector('[data-chip="retirado"], [data-chip="solo-lectura"]')).toBeNull();
  });

  it('con plat.parametro.editar la acción es «Configurar», salvo en no editables y retirados, que llevan «Ver»', async () => {
    await abrir([RESPUESTA_SABADO_HABIL, RESPUESTA_DIAS_GRACIA, RESPUESTA_RETIRADO]);

    expect(acciones()).toEqual(['configurar', 'ver', 'ver']);
  });

  it('con solo plat.parametro.leer todas las filas llevan «Ver»', async () => {
    sesion.conPermisos(PERMISOS_PARAMETROS.leer);
    await abrir();

    expect(acciones()).toEqual(['ver', 'ver']);
  });

  it('«Configurar» y «Ver» abren el panel con la fila y el encabezado del efectivo; al cambiar, recarga y devuelve la fila nueva', async () => {
    await abrir();

    elemento().querySelector<HTMLButtonElement>('[data-accion="configurar"]')?.click();
    elemento().querySelector<HTMLButtonElement>('[data-accion="ver"]')?.click();

    const datos = abrirPanel.mock.calls.map((llamada) => (llamada[1] as { datos: DatosParametroPanel }).datos);
    expect(datos.map((dato) => [dato.parametro.codigo, dato.tituloEfectivo])).toEqual([
      [CODIGO_SABADO_HABIL, 'Efectivo en Cayma'],
      [CODIGO_DIAS_GRACIA, 'Efectivo en Cayma'],
    ]);

    const filaNueva = datos[0].alCambiar();
    await estable(fixture);
    await responder(pedidos()[0], [{ ...RESPUESTA_SABADO_HABIL, efectivo: { valor: false, origen: 'TENANT' } }]);
    expect((await filaNueva)?.efectivo).toEqual({ valor: false, origen: 'TENANT' });
    expect(filas()[0][3]).toBe('NoTenant');
  });

  it('si el panel cierra con no-existe, la lista recarga', async () => {
    await abrir();
    resultadoDelPanel = 'no-existe';

    elemento().querySelector<HTMLButtonElement>('[data-accion="ver"]')?.click();
    await estable(fixture);

    await responder(pedidos()[0], [RESPUESTA_SABADO_HABIL]);
    expect(filas()).toHaveLength(1);
  });

  it('sin parámetros ni filtros dice «Aún no hay parámetros»', async () => {
    await abrir([]);

    expect(texto(elemento().querySelector('vit-estado-vacio'))).toContain(MENSAJES_PARAMETROS.sinParametros);
    expect(elemento().querySelector('vit-tabla')).toBeNull();
  });

  it('con filtros y sin resultados dice «Ningún parámetro coincide con los filtros»', async () => {
    await abrir();

    pagina().filtrar({ busqueda: 'nada', producto: null });
    await estable(fixture);
    await responder(pedidos()[0], []);

    expect(texto(elemento().querySelector('vit-tabla'))).toContain(MENSAJES_PARAMETROS.sinCoincidencias);
  });

  it('un error de la API se muestra y no deja filas', async () => {
    await montar();

    pedidos()[0].flush({ codigo: 'NO_AUTORIZADO', mensaje: 'No tienes permiso para ver los parámetros' }, { status: 403, statusText: 'Forbidden' });
    await estable(fixture);

    expect(texto(elemento().querySelector('[data-error="api"]'))).toBe('No tienes permiso para ver los parámetros');
    expect(filas()).toEqual([]);
    expect(elemento().querySelector('vit-estado-vacio')?.textContent).not.toContain(MENSAJES_PARAMETROS.sinParametros);
  });
});
