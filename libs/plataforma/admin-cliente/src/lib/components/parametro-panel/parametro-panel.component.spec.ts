import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../../testing/catalogos-de-prueba';
import { DobleSesion } from '../../../testing/doble-sesion';
import { estable } from '../../../testing/estable';
import { API_URL } from '../../../testing/http-de-prueba';
import {
  CODIGO_DIAS_GRACIA,
  CODIGO_SABADO_HABIL,
  DIAS_AVISO,
  DIAS_GRACIA,
  RESPUESTA_DETALLE_SABADO_HABIL,
  SABADO_HABIL,
  SUCURSAL_CAYMA,
} from '../../../testing/parametros-de-prueba';
import { EMPRESA_SABORES, SUCURSAL_CAYMA as CAYMA, URL_EMPRESAS, urlSucursalesDe } from '../../../testing/series-de-prueba';
import type { DetalleParametroRespuesta, Parametro } from '../../models/parametro';
import { PERMISOS_PARAMETROS } from '../../models/permisos-parametros';
import { formatearFechaHora } from '../../utils/formato';
import { ParametroPanelComponent, type DatosParametroPanel } from './parametro-panel.component';

const URL_PARAMETROS = `${API_URL}/cfg/parametros`;
const urlDe = (codigo: string) => `${URL_PARAMETROS}/${codigo}`;
const MODIFICADO_EN = RESPUESTA_DETALLE_SABADO_HABIL.niveles[0].modificado_en;
const NIVEL_TENANT = RESPUESTA_DETALLE_SABADO_HABIL.niveles[0];
const NIVEL_CAYMA = RESPUESTA_DETALLE_SABADO_HABIL.niveles[1];

/** `dias_gracia` con un valor de tenant anterior a que la plataforma lo fijara. */
const DETALLE_DIAS_GRACIA_CON_VALOR_VIEJO: DetalleParametroRespuesta = {
  definicion: {
    codigo: CODIGO_DIAS_GRACIA,
    producto_codigo: 'PLAT',
    descripcion: DIAS_GRACIA.descripcion,
    tipo: 'NUMERO',
    alcance_maximo: 'TENANT',
    valor_defecto: 5,
    esquema: null,
    obsoleto: false,
    editable: false,
  },
  niveles: [{ ...NIVEL_TENANT, valor: 3, fuera_de_alcance: true }],
};

describe('ParametroPanelComponent (spec 61)', () => {
  let fixture: ComponentFixture<ParametroPanelComponent>;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;
  let sesion: DobleSesion;
  let cerrar: ReturnType<typeof vi.fn>;
  let alCambiar: ReturnType<typeof vi.fn<() => Promise<Parametro | undefined>>>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = (nodo: Element | null | undefined) => nodo?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const niveles = () => [...elemento().querySelectorAll('[data-nivel]')];
  const botonesRestablecer = () => [...elemento().querySelectorAll<HTMLButtonElement>('[data-accion="restablecer"]')];

  async function abrir(parametro: Parametro, detalle: DetalleParametroRespuesta | null = RESPUESTA_DETALLE_SABADO_HABIL): Promise<void> {
    avisos = crearDobleAvisos();
    cerrar = vi.fn();
    alCambiar = vi.fn(async () => parametro);
    const datos: DatosParametroPanel = { parametro, tituloEfectivo: 'Efectivo en Cayma', alCambiar };
    TestBed.configureTestingModule({
      imports: [ParametroPanelComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: SesionService, useValue: sesion },
        { provide: AvisosService, useValue: avisos },
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ParametroPanelComponent);
    await fixture.whenStable();
    if (!detalle) return;
    http.expectOne(urlDe(parametro.codigo)).flush(detalle);
    await estable(fixture);
    await responderUbicaciones();
  }

  /** El formulario, cuando sale y el parámetro admite empresa o sucursal, pide las del tenant. */
  async function responderUbicaciones(): Promise<void> {
    for (const pedido of http.match((candidato) => candidato.url === URL_EMPRESAS)) pedido.flush({ items: [EMPRESA_SABORES], total: 1 });
    await estable(fixture);
    for (const pedido of http.match((candidato) => candidato.url === urlSucursalesDe(EMPRESA_SABORES.id))) pedido.flush({ items: [CAYMA], total: 1 });
    await estable(fixture);
  }

  beforeEach(() => {
    sesion = new DobleSesion();
    sesion.contexto.set({
      permisos: [PERMISOS_PARAMETROS.leer, PERMISOS_PARAMETROS.editar],
      mfaVigente: false,
      sucursales: [{ id: SUCURSAL_CAYMA, empresaId: EMPRESA_SABORES.id, codigo: 'CAYMA', nombre: 'Cayma' }],
      sucursalActual: SUCURSAL_CAYMA,
    });
  });

  afterEach(() => http.verify());

  it('muestra el efectivo de la fila de la lista, la definición y los niveles de tenant a sucursal', async () => {
    await abrir(SABADO_HABIL, { ...RESPUESTA_DETALLE_SABADO_HABIL, niveles: [NIVEL_CAYMA, NIVEL_TENANT] });

    expect(texto(elemento().querySelector('h2'))).toBe('El sábado cuenta como día hábil');
    expect(texto(elemento().querySelector('[data-codigo]'))).toBe(CODIGO_SABADO_HABIL);
    expect(texto(elemento().querySelector('[data-efectivo]'))).toBe('tuneEfectivo en CaymaSíSucursal');
    expect(texto(elemento().querySelector('[data-seccion="definicion"]'))).toBe('TipoSí / NoSe configura hastaSucursalPor defectoSíRestriccionesSin restricciones');
    const modificado = `Modificado el ${formatearFechaHora(new Date(MODIFICADO_EN))}`;
    expect(niveles().map((nivel) => texto(nivel.firstElementChild))).toEqual([`TenantTodo el tenant${modificado}`, `SucursalCayma${modificado}`]);
    expect(niveles().map((nivel) => texto(nivel.querySelector('[data-valor]')))).toEqual(['No', 'Sí']);
    expect(elemento().querySelector('[data-nota="no-editable"], [data-chip="sin-efecto"]')).toBeNull();
  });

  it('sin niveles dice «Ninguno: se usa el de por defecto»', async () => {
    await abrir(SABADO_HABIL, { ...RESPUESTA_DETALLE_SABADO_HABIL, niveles: [] });

    expect(texto(elemento().querySelector('[data-sin-niveles]'))).toBe('Ninguno: se usa el de por defecto');
    expect(niveles()).toEqual([]);
  });

  it('un defecto JSON sale formateado en un bloque y las restricciones nombran sus campos', async () => {
    const cuota: Parametro = {
      ...DIAS_GRACIA,
      codigo: 'plat.identidad.cuota_incluidas',
      tipo: 'JSON',
      valorDefecto: { BASICO: 200, PRO: 500 },
      esquema: { type: 'object', properties: { BASICO: { type: 'integer' }, PRO: { type: 'integer' } } },
      efectivo: { valor: { BASICO: 200, PRO: 500 }, origen: 'DEFECTO' },
    };
    await abrir(cuota, {
      definicion: { ...DETALLE_DIAS_GRACIA_CON_VALOR_VIEJO.definicion, codigo: cuota.codigo, tipo: 'JSON', valor_defecto: cuota.valorDefecto, esquema: cuota.esquema },
      niveles: [],
    });

    expect(elemento().querySelector('[data-defecto-json]')?.textContent).toBe('{\n  "BASICO": 200,\n  "PRO": 500\n}');
    expect(texto(elemento().querySelector('[data-seccion="definicion"]'))).toContain('Por defectoVer abajoRestriccionesCampos: BASICO, PRO');
  });

  it('un nivel fuera de alcance sale tachado, con «Sin efecto» y la nota del máximo; solo tiene «Restablecer»', async () => {
    await abrir(SABADO_HABIL, {
      definicion: { ...RESPUESTA_DETALLE_SABADO_HABIL.definicion, alcance_maximo: 'EMPRESA' },
      niveles: [NIVEL_TENANT, { ...NIVEL_CAYMA, fuera_de_alcance: true }],
    });

    const [tenant, cayma] = niveles();
    expect(tenant.querySelector('[data-chip="sin-efecto"]')).toBeNull();
    expect(cayma.querySelector('[data-valor]')?.className).toContain('line-through');
    expect(texto(cayma.querySelector('[data-chip="sin-efecto"]'))).toBe('Sin efecto');
    expect(texto(cayma.querySelector('[data-nota="sin-efecto"]'))).toBe('warning Ya no aplica: este parámetro se configura hasta empresa. Restablécelo para limpiarlo.');
    expect([...tenant.querySelectorAll('[data-accion]')].map((boton) => boton.getAttribute('data-accion'))).toEqual(['editar', 'restablecer']);
    expect([...cayma.querySelectorAll('[data-accion]')].map((boton) => boton.getAttribute('data-accion'))).toEqual(['restablecer']);
  });

  it('un no editable muestra la franja y el chip «Solo lectura»; su valor viejo solo se puede restablecer', async () => {
    await abrir(DIAS_GRACIA, DETALLE_DIAS_GRACIA_CON_VALOR_VIEJO);

    expect(texto(elemento().querySelector('[data-nota="no-editable"]'))).toContain('La plataforma fija este parámetro; solo cuenta el valor por defecto');
    expect(texto(elemento().querySelector('[data-chip="solo-lectura"]'))).toBe('lockSolo lectura');
    expect(texto(elemento().querySelector('[data-nota="sin-efecto"]'))).toBe('warning La plataforma fija este parámetro. Restablécelo para limpiarlo.');
    expect(botonesRestablecer()).toHaveLength(1);
    expect(elemento().querySelector('vit-parametro-formulario, [data-accion="editar"]')).toBeNull();
  });

  it('un no editable sin valores viejos no muestra la sección de niveles', async () => {
    await abrir(DIAS_GRACIA, { ...DETALLE_DIAS_GRACIA_CON_VALOR_VIEJO, niveles: [] });

    expect(elemento().querySelector('[data-seccion="niveles"]')).toBeNull();
  });

  it('la definición consultada manda: si se retiró después de listar, sale el chip «Retirado»', async () => {
    await abrir(SABADO_HABIL, { ...RESPUESTA_DETALLE_SABADO_HABIL, definicion: { ...RESPUESTA_DETALLE_SABADO_HABIL.definicion, obsoleto: true } });

    expect(texto(elemento().querySelector('[data-chip="retirado"]'))).toBe('Retirado');
    expect(botonesRestablecer()).toHaveLength(2);
    expect(elemento().querySelector('vit-parametro-formulario, [data-accion="editar"]')).toBeNull();
  });

  it('con solo plat.parametro.leer las filas no tienen botones', async () => {
    sesion.conPermisos(PERMISOS_PARAMETROS.leer);
    await abrir(SABADO_HABIL);

    expect(niveles()).toHaveLength(2);
    expect(botonesRestablecer()).toEqual([]);
    expect(elemento().querySelector('vit-parametro-formulario, [data-accion="editar"]')).toBeNull();
  });

  it('con plat.parametro.editar muestra el formulario; «Editar» lo llena con la fila y la resalta', async () => {
    await abrir(SABADO_HABIL);
    const titulo = () => texto(elemento().querySelector('[data-titulo-formulario]'));
    const enEdicion = () => niveles().map((nivel) => nivel.hasAttribute('data-editando'));

    expect(titulo()).toBe('Editar el valor de Cayma');
    expect(enEdicion()).toEqual([false, true]);

    elemento().querySelector<HTMLButtonElement>('[data-accion="editar"]')?.click();
    await estable(fixture);

    expect(titulo()).toBe('Editar el valor de Todo el tenant');
    expect(enEdicion()).toEqual([true, false]);
  });

  it('al guardar un valor recarga el panel y la lista, y sigue abierto', async () => {
    await abrir(DIAS_AVISO, { definicion: { ...RESPUESTA_DETALLE_SABADO_HABIL.definicion, codigo: DIAS_AVISO.codigo, tipo: 'NUMERO', alcance_maximo: 'TENANT', valor_defecto: 30 }, niveles: [] });
    alCambiar.mockResolvedValue({ ...DIAS_AVISO, efectivo: { valor: 30, origen: 'TENANT' } });

    elemento().querySelector<HTMLButtonElement>('[data-accion="guardar"]')?.click();
    await estable(fixture);
    http.expectOne((pedido) => pedido.method === 'PUT').flush({ cambiado: true });
    await estable(fixture);
    http.expectOne(urlDe(DIAS_AVISO.codigo)).flush({
      definicion: { ...RESPUESTA_DETALLE_SABADO_HABIL.definicion, codigo: DIAS_AVISO.codigo, tipo: 'NUMERO', alcance_maximo: 'TENANT', valor_defecto: 30 },
      niveles: [{ ...NIVEL_TENANT, valor: 30 }],
    });
    await estable(fixture);

    expect(alCambiar).toHaveBeenCalledTimes(1);
    expect(niveles()).toHaveLength(1);
    expect(texto(elemento().querySelector('[data-efectivo]'))).toBe('tuneEfectivo en Cayma30Tenant');
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('restablecer confirma, borra con confirmar=true, avisa el efectivo nuevo y recarga el panel y la lista', async () => {
    await abrir(SABADO_HABIL);
    alCambiar.mockResolvedValue({ ...SABADO_HABIL, efectivo: { valor: false, origen: 'TENANT' } });

    botonesRestablecer()[1].click();
    await estable(fixture);

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith({
      titulo: '¿Restablecer el valor de Cayma?',
      texto: 'Se borra el valor Sí de sucursal Cayma. Cayma vuelve a heredar el valor de su nivel superior o el de por defecto.',
      textoConfirmar: 'Restablecer',
    });
    const borrado = http.expectOne((pedido) => pedido.method === 'DELETE' && pedido.url === `${urlDe(CODIGO_SABADO_HABIL)}/valores`);
    expect(borrado.request.params.toString()).toBe(`alcance=SUCURSAL&confirmar=true&sucursal_id=${SUCURSAL_CAYMA}`);
    borrado.flush({ restablecido: true, efectivo: { valor: false, origen: 'TENANT' } });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Cayma ahora usa No (Tenant)');
    http.expectOne(urlDe(CODIGO_SABADO_HABIL)).flush({ ...RESPUESTA_DETALLE_SABADO_HABIL, niveles: [NIVEL_TENANT] });
    await estable(fixture);
    expect(alCambiar).toHaveBeenCalledTimes(1);
    expect(niveles()).toHaveLength(1);
    expect(texto(elemento().querySelector('[data-efectivo]'))).toBe('tuneEfectivo en CaymaNoTenant');
  });

  it('el nivel tenant se confirma sin repetir «tenant»', async () => {
    avisos = crearDobleAvisos();
    await abrir(SABADO_HABIL);
    avisos.confirmarDestructiva.mockResolvedValue({ confirmado: false });

    botonesRestablecer()[0].click();
    await estable(fixture);

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith({
      titulo: '¿Restablecer el valor de Todo el tenant?',
      texto: 'Se borra el valor No de todo el tenant. Vuelve a usarse el valor de por defecto.',
      textoConfirmar: 'Restablecer',
    });
    expect(alCambiar).not.toHaveBeenCalled();
  });

  it('un 404 VALOR_NO_CONFIGURADO avisa que ya se había restablecido y recarga el panel', async () => {
    await abrir(SABADO_HABIL);

    botonesRestablecer()[1].click();
    await estable(fixture);
    http
      .expectOne((pedido) => pedido.method === 'DELETE')
      .flush({ codigo: 'VALOR_NO_CONFIGURADO', mensaje: 'No hay valor configurado en ese nivel' }, { status: 404, statusText: 'Not Found' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('info', 'Ese valor ya se había restablecido');
    http.expectOne(urlDe(CODIGO_SABADO_HABIL)).flush({ ...RESPUESTA_DETALLE_SABADO_HABIL, niveles: [NIVEL_TENANT] });
    await estable(fixture);
    expect(niveles()).toHaveLength(1);
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('un 403 ACTOR_SIN_ALCANCE avisa y no cambia la fila ni recarga', async () => {
    await abrir(SABADO_HABIL);

    botonesRestablecer()[1].click();
    await estable(fixture);
    http.expectOne((pedido) => pedido.method === 'DELETE').flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'Sin alcance' }, { status: 403, statusText: 'Forbidden' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'No tienes alcance sobre ese nivel');
    expect(niveles()).toHaveLength(2);
    expect(alCambiar).not.toHaveBeenCalled();
  });

  it('un 404 al consultar avisa «El parámetro ya no existe» y cierra con no-existe', async () => {
    await abrir(DIAS_AVISO, null);

    http.expectOne(urlDe(DIAS_AVISO.codigo)).flush({ codigo: 'PARAMETRO_NO_DEFINIDO', mensaje: 'No existe' }, { status: 404, statusText: 'Not Found' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'El parámetro ya no existe');
    expect(cerrar).toHaveBeenCalledWith('no-existe');
  });

  it('otro error al consultar se muestra en el panel, que conserva el efectivo y la definición de la fila', async () => {
    await abrir(DIAS_AVISO, null);

    http.expectOne(urlDe(DIAS_AVISO.codigo)).flush({ codigo: 'ERROR', mensaje: 'No se pudo consultar' }, { status: 500, statusText: 'Error' });
    await estable(fixture);

    expect(texto(elemento().querySelector('[data-error="api"]'))).toBe('No se pudo consultar');
    expect(texto(elemento().querySelector('[data-seccion="definicion"]'))).toContain('RestriccionesNúmero entero entre 1 y 90');
    expect(cerrar).not.toHaveBeenCalled();
  });
});
