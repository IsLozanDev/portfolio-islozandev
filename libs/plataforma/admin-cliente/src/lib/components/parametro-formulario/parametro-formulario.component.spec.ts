import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import type { FormControl, FormGroup } from '@angular/forms';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../../testing/catalogos-de-prueba';
import { DobleSesion } from '../../../testing/doble-sesion';
import { estable } from '../../../testing/estable';
import { API_URL } from '../../../testing/http-de-prueba';
import { CODIGO_SABADO_HABIL, DETALLE_SABADO_HABIL, DIAS_AVISO, SABADO_HABIL } from '../../../testing/parametros-de-prueba';
import { EMPRESA_ANDINA, EMPRESA_SABORES, SUCURSAL_CAYMA, SUCURSAL_YANAHUARA, URL_EMPRESAS, urlSucursalesDe } from '../../../testing/series-de-prueba';
import type { AlcanceParametro, DefinicionParametro, NivelParametro, ValorEfectivo } from '../../models/parametro';
import { PERMISOS_PARAMETROS } from '../../models/permisos-parametros';
import { ParametroFormularioComponent } from './parametro-formulario.component';

const urlValoresDe = (codigo: string) => `${API_URL}/cfg/parametros/${codigo}/valores`;
const [NIVEL_TENANT, NIVEL_CAYMA] = DETALLE_SABADO_HABIL.niveles;
const TEXTO_MONEDA: DefinicionParametro = { ...DIAS_AVISO, codigo: 'plat.general.moneda', tipo: 'TEXTO', valorDefecto: 'PEN', esquema: { enum: ['PEN', 'USD'] } };
const JSON_CUOTAS: DefinicionParametro = { ...DIAS_AVISO, codigo: 'plat.prueba.cuotas', tipo: 'JSON', valorDefecto: { BASICO: 200 }, esquema: null };

type Controles = { alcance: FormControl<AlcanceParametro>; empresaId: FormControl<string | null>; sucursalId: FormControl<string | null>; valor: FormControl<string | boolean> };
interface Interno {
  formulario: FormGroup<Controles>;
  elegirNivel(): void;
  elegirEntidad(): void;
}

describe('ParametroFormularioComponent (spec 61)', () => {
  let fixture: ComponentFixture<ParametroFormularioComponent>;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;
  let sesion: DobleSesion;
  let guardado: ReturnType<typeof vi.fn<() => void>>;
  let rechazado: ReturnType<typeof vi.fn<() => void>>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = (selector: string) => elemento().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const interno = () => fixture.componentInstance as unknown as Interno;
  const controles = () => interno().formulario.controls;
  const boton = (nombre: string) => elemento().querySelector<HTMLButtonElement>(`[data-accion="${nombre}"]`);
  const pedidoDeFijar = (codigo: string) => http.expectOne((pedido) => pedido.method === 'PUT' && pedido.url === urlValoresDe(codigo));

  async function elegirNivel(alcance: AlcanceParametro): Promise<void> {
    controles().alcance.setValue(alcance);
    interno().elegirNivel();
    await estable(fixture);
  }

  async function escribir(valor: string | boolean): Promise<void> {
    controles().valor.setValue(valor);
    controles().valor.markAsTouched();
    await estable(fixture);
  }

  async function guardar(): Promise<void> {
    boton('guardar')?.click();
    await estable(fixture);
  }

  async function responderUbicaciones(): Promise<void> {
    http.expectOne((pedido) => pedido.url === URL_EMPRESAS).flush({ items: [EMPRESA_SABORES, EMPRESA_ANDINA], total: 2 });
    await estable(fixture);
    http.expectOne((pedido) => pedido.url === urlSucursalesDe(EMPRESA_SABORES.id)).flush({ items: [SUCURSAL_CAYMA], total: 1 });
    http.expectOne((pedido) => pedido.url === urlSucursalesDe(EMPRESA_ANDINA.id)).flush({ items: [SUCURSAL_YANAHUARA], total: 1 });
    await estable(fixture);
  }

  async function montar(
    definicion: DefinicionParametro,
    niveles: readonly NivelParametro[] = [],
    efectivo: ValorEfectivo = { valor: definicion.valorDefecto, origen: 'DEFECTO' },
  ): Promise<void> {
    avisos = crearDobleAvisos();
    TestBed.configureTestingModule({
      imports: [ParametroFormularioComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: SesionService, useValue: sesion },
        { provide: AvisosService, useValue: avisos },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ParametroFormularioComponent);
    fixture.componentRef.setInput('definicion', definicion);
    fixture.componentRef.setInput('niveles', niveles);
    fixture.componentRef.setInput('efectivo', efectivo);
    guardado = vi.fn<() => void>();
    rechazado = vi.fn<() => void>();
    fixture.componentInstance.guardado.subscribe(guardado);
    fixture.componentInstance.rechazado.subscribe(rechazado);
    await estable(fixture);
    if (definicion.alcanceMaximo !== 'TENANT') await responderUbicaciones();
  }

  beforeEach(() => {
    sesion = new DobleSesion();
    sesion.contexto.set({
      permisos: [PERMISOS_PARAMETROS.leer, PERMISOS_PARAMETROS.editar],
      mfaVigente: false,
      sucursales: [{ id: SUCURSAL_CAYMA.id, empresaId: EMPRESA_SABORES.id, codigo: 'CAYMA', nombre: SUCURSAL_CAYMA.nombre }],
      sucursalActual: SUCURSAL_CAYMA.id,
    });
  });

  afterEach(() => http.verify());

  it('abre en el nivel más específico permitido con la sucursal de la sesión y su valor ya configurado', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);

    expect(interno().formulario.getRawValue()).toEqual({ alcance: 'SUCURSAL', empresaId: null, sucursalId: SUCURSAL_CAYMA.id, valor: true });
    expect(texto('[data-titulo-formulario]')).toBe('Editar el valor de Cayma');
    expect(fixture.componentInstance.nivelElegido()).toBe(NIVEL_CAYMA);
  });

  it('un booleano se edita con un interruptor que lleva la descripción como etiqueta', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);

    const interruptor = elemento().querySelector('[data-campo="valor"] [role="switch"]');
    expect(interruptor?.getAttribute('aria-checked')).toBe('true');
    expect(texto('[data-campo="valor"]')).toBe('El sábado cuenta como día hábil');
  });

  it('TR-CA-081: el selector de nivel nunca ofrece uno mayor que el alcance máximo', async () => {
    await montar({ ...SABADO_HABIL, alcanceMaximo: 'EMPRESA' });

    const niveles = (fixture.componentInstance as unknown as { nivelesPermitidos(): AlcanceParametro[] }).nivelesPermitidos();
    expect(niveles).toEqual(['TENANT', 'EMPRESA']);
    expect(interno().formulario.getRawValue()).toMatchObject({ alcance: 'EMPRESA', empresaId: EMPRESA_SABORES.id, sucursalId: null });
  });

  it('un parámetro de tenant no pide empresas ni sucursales y abre con el efectivo', async () => {
    await montar(DIAS_AVISO);

    expect(interno().formulario.getRawValue()).toEqual({ alcance: 'TENANT', empresaId: null, sucursalId: null, valor: '30' });
    expect(texto('[data-titulo-formulario]')).toBe('Fijar un valor');
    expect(elemento().querySelector('[data-campo="empresa"], [data-campo="sucursal"]')).toBeNull();
    expect(elemento().querySelector('[data-campo="valor"]')?.getAttribute('inputmode')).toBe('decimal');
    expect(texto('[data-ayuda="valor"]')).toBe('Número entero entre 1 y 90');
  });

  it('al cambiar de nivel o de entidad, el valor inicial es el de ese nivel o, si no tiene, el efectivo', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);

    await elegirNivel('TENANT');
    expect(controles().valor.value).toBe(false);
    expect(texto('[data-titulo-formulario]')).toBe('Editar el valor de Todo el tenant');

    await elegirNivel('EMPRESA');
    expect(interno().formulario.getRawValue()).toEqual({ alcance: 'EMPRESA', empresaId: EMPRESA_SABORES.id, sucursalId: null, valor: true });
    expect(texto('[data-titulo-formulario]')).toBe('Fijar un valor');

    await elegirNivel('SUCURSAL');
    controles().sucursalId.setValue(SUCURSAL_YANAHUARA.id);
    interno().elegirEntidad();
    await estable(fixture);
    expect(controles().valor.value).toBe(true);
    expect(fixture.componentInstance.nivelElegido()).toBeNull();
  });

  it('«Editar» de una fila llena nivel, entidad y valor', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);

    fixture.componentInstance.editar(NIVEL_TENANT);
    await estable(fixture);

    expect(interno().formulario.getRawValue()).toEqual({ alcance: 'TENANT', empresaId: null, sucursalId: null, valor: false });
    expect(texto('[data-titulo-formulario]')).toBe('Editar el valor de Todo el tenant');
  });

  it('un número mal escrito muestra «Se esperaba un número» y deshabilita Guardar', async () => {
    await montar(DIAS_AVISO);

    await escribir('treinta');

    expect(texto('[data-error="valor"]')).toBe('Se esperaba un número');
    expect(boton('guardar')?.disabled).toBe(true);
  });

  it('un JSON roto bloquea Guardar y uno válido se envía como objeto', async () => {
    await montar(JSON_CUOTAS);
    expect(controles().valor.value).toBe('{\n  "BASICO": 200\n}');

    await escribir('{ "BASICO": ');
    expect(texto('[data-error="valor"]')).toContain('El JSON no es válido');
    expect(boton('guardar')?.disabled).toBe(true);

    await escribir('{ "BASICO": 300 }');
    await guardar();
    const pedido = pedidoDeFijar(JSON_CUOTAS.codigo);
    expect(pedido.request.body).toEqual({ alcance: 'TENANT', valor: { BASICO: 300 } });
    pedido.flush({ cambiado: true });
    await estable(fixture);
  });

  it('sin sucursal elegida en el nivel Sucursal no se puede guardar', async () => {
    sesion.conPermisos(PERMISOS_PARAMETROS.editar);
    await montar(SABADO_HABIL);

    expect(controles().sucursalId.value).toBeNull();
    expect(boton('guardar')?.disabled).toBe(true);
  });

  it('TR-CA-080: guardar hace PUT con el alcance, la sucursal y el valor; avisa y emite guardado', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);
    await escribir(false);

    await guardar();
    const pedido = pedidoDeFijar(CODIGO_SABADO_HABIL);
    expect(pedido.request.body).toEqual({ alcance: 'SUCURSAL', sucursal_id: SUCURSAL_CAYMA.id, valor: false });
    pedido.flush({ cambiado: true });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Valor guardado en Cayma');
    expect(guardado).toHaveBeenCalledTimes(1);
  });

  it('un texto se envía tal cual en el nivel empresa', async () => {
    await montar({ ...TEXTO_MONEDA, alcanceMaximo: 'EMPRESA' });
    expect(texto('[data-ayuda="valor"]')).toBe('Uno de: PEN, USD');
    await escribir('USD');

    await guardar();
    const pedido = pedidoDeFijar(TEXTO_MONEDA.codigo);
    expect(pedido.request.body).toEqual({ alcance: 'EMPRESA', empresa_id: EMPRESA_SABORES.id, valor: 'USD' });
    pedido.flush({ cambiado: true });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Valor guardado en Sabores SAC');
  });

  it('cambiado: false avisa «El valor ya era ese; no hubo cambios» y no emite', async () => {
    await montar(DIAS_AVISO);

    await guardar();
    pedidoDeFijar(DIAS_AVISO.codigo).flush({ cambiado: false });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('info', 'El valor ya era ese; no hubo cambios');
    expect(guardado).not.toHaveBeenCalled();
  });

  it('TR-CA-082: un 400 VALOR_INVALIDO muestra el mensaje del servidor bajo el campo Valor', async () => {
    await montar(DIAS_AVISO);
    await escribir('120');

    await guardar();
    pedidoDeFijar(DIAS_AVISO.codigo).flush({ codigo: 'VALOR_INVALIDO', mensaje: 'El valor debe estar entre 1 y 90' }, { status: 400, statusText: 'Bad Request' });
    await estable(fixture);

    expect(texto('[data-error="valor"]')).toBe('El valor debe estar entre 1 y 90');
    expect(controles().valor.value).toBe('120');
    expect(avisos.toast).not.toHaveBeenCalled();
  });

  it('un 400 ALCANCE_NO_PERMITIDO sale bajo el campo Nivel', async () => {
    await montar(DIAS_AVISO);

    await guardar();
    pedidoDeFijar(DIAS_AVISO.codigo).flush({ codigo: 'ALCANCE_NO_PERMITIDO', mensaje: 'Ese nivel no se permite' }, { status: 400, statusText: 'Bad Request' });
    await estable(fixture);

    expect(texto('[data-error="nivel"]')).toBe('Ese nivel no se permite');
  });

  it('un 403 ACTOR_SIN_ALCANCE avisa «No tienes alcance sobre ese nivel» y conserva lo escrito', async () => {
    await montar(DIAS_AVISO);
    await escribir('45');

    await guardar();
    pedidoDeFijar(DIAS_AVISO.codigo).flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'Sin alcance' }, { status: 403, statusText: 'Forbidden' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'No tienes alcance sobre ese nivel');
    expect(controles().valor.value).toBe('45');
    expect(guardado).not.toHaveBeenCalled();
    expect(rechazado).not.toHaveBeenCalled();
  });

  it.each(['PARAMETRO_OBSOLETO', 'PARAMETRO_NO_EDITABLE'])('un 409 %s avisa con el mensaje y emite rechazado', async (codigo) => {
    await montar(DIAS_AVISO);

    await guardar();
    pedidoDeFijar(DIAS_AVISO.codigo).flush({ codigo, mensaje: 'Este parámetro ya no admite valores' }, { status: 409, statusText: 'Conflict' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'Este parámetro ya no admite valores');
    expect(rechazado).toHaveBeenCalledTimes(1);
  });

  it('un 404 NO_ENCONTRADO avisa y vuelve a pedir empresas y sucursales', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);

    await guardar();
    pedidoDeFijar(CODIGO_SABADO_HABIL).flush({ codigo: 'NO_ENCONTRADO', mensaje: 'La sucursal no existe' }, { status: 404, statusText: 'Not Found' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'La sucursal no existe');
    await responderUbicaciones();
  });

  it('«Limpiar» vuelve al nivel y al valor iniciales', async () => {
    await montar(SABADO_HABIL, DETALLE_SABADO_HABIL.niveles, SABADO_HABIL.efectivo);
    await elegirNivel('TENANT');
    await escribir(true);

    boton('limpiar')?.click();
    await estable(fixture);

    expect(interno().formulario.getRawValue()).toEqual({ alcance: 'SUCURSAL', empresaId: null, sucursalId: SUCURSAL_CAYMA.id, valor: true });
    expect(controles().valor.touched).toBe(false);
  });
});
