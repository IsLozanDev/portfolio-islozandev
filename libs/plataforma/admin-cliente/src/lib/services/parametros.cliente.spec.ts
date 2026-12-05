import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import {
  CODIGO_DIAS_GRACIA,
  CODIGO_SABADO_HABIL,
  DETALLE_SABADO_HABIL,
  RESPUESTA_DETALLE_SABADO_HABIL,
  RESPUESTA_SABADO_HABIL,
  SABADO_HABIL,
  SUCURSAL_CAYMA,
} from '../../testing/parametros-de-prueba';
import { ErrorAdmin } from '../models/error-admin';
import { ParametrosCliente } from './parametros.cliente';

const URL_PARAMETROS = `${API_URL}/cfg/parametros`;
const URL_VALORES_SABADO = `${URL_PARAMETROS}/${CODIGO_SABADO_HABIL}/valores`;

describe('ParametrosCliente (spec 61)', () => {
  let http: HttpTestingController;
  let cliente: ParametrosCliente;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(ParametrosCliente);
  });

  afterEach(() => http.verify());

  it('listar sin filtros no envía parámetros y devuelve los parámetros en camelCase', async () => {
    const respuesta = cliente.listar({});

    const peticion = http.expectOne(URL_PARAMETROS);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.keys()).toEqual([]);
    peticion.flush([RESPUESTA_SABADO_HABIL]);

    await expect(respuesta).resolves.toEqual([SABADO_HABIL]);
  });

  it('listar envía producto, q y obsoletos', async () => {
    const respuesta = cliente.listar({ producto: 'PLAT', q: 'sábado', obsoletos: true });

    const peticion = http.expectOne((solicitud) => solicitud.url === URL_PARAMETROS);
    expect(peticion.request.params.get('producto')).toBe('PLAT');
    expect(peticion.request.params.get('q')).toBe('sábado');
    expect(peticion.request.params.get('obsoletos')).toBe('true');
    peticion.flush([]);

    await expect(respuesta).resolves.toEqual([]);
  });

  it('consultar devuelve la definición y los niveles', async () => {
    const respuesta = cliente.consultar(CODIGO_SABADO_HABIL);

    http.expectOne(`${URL_PARAMETROS}/${CODIGO_SABADO_HABIL}`).flush(RESPUESTA_DETALLE_SABADO_HABIL);

    await expect(respuesta).resolves.toEqual(DETALLE_SABADO_HABIL);
  });

  it('fijar envía PUT con el nivel en snake_case y el valor con su tipo, y dice si cambió', async () => {
    const respuesta = cliente.fijar(CODIGO_SABADO_HABIL, { alcance: 'SUCURSAL', empresaId: null, sucursalId: SUCURSAL_CAYMA, valor: true });

    const peticion = http.expectOne(URL_VALORES_SABADO);
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({ alcance: 'SUCURSAL', sucursal_id: SUCURSAL_CAYMA, valor: true });
    peticion.flush({ alcance: 'SUCURSAL', empresa_id: null, sucursal_id: SUCURSAL_CAYMA, valor: true, modificado_en: '2026-11-28T15:00:00.000Z', cambiado: false });

    await expect(respuesta).resolves.toEqual({ cambiado: false });
  });

  it('restablecer envía DELETE con confirmar=true y devuelve lo que hereda el nivel', async () => {
    const respuesta = cliente.restablecer(CODIGO_SABADO_HABIL, { alcance: 'SUCURSAL', empresaId: null, sucursalId: SUCURSAL_CAYMA });

    const peticion = http.expectOne((solicitud) => solicitud.url === URL_VALORES_SABADO);
    expect(peticion.request.method).toBe('DELETE');
    expect(peticion.request.params.get('alcance')).toBe('SUCURSAL');
    expect(peticion.request.params.get('sucursal_id')).toBe(SUCURSAL_CAYMA);
    expect(peticion.request.params.get('confirmar')).toBe('true');
    expect(peticion.request.params.has('empresa_id')).toBe(false);
    peticion.flush({ efectivo: { valor: false, origen: 'TENANT' } });

    await expect(respuesta).resolves.toEqual({ valor: false, origen: 'TENANT' });
  });

  it('un 409 PARAMETRO_NO_EDITABLE sale como ErrorAdmin con el código, el mensaje y el estado', async () => {
    const respuesta = cliente.fijar(CODIGO_DIAS_GRACIA, { alcance: 'TENANT', empresaId: null, sucursalId: null, valor: 30 });

    http
      .expectOne(`${URL_PARAMETROS}/${CODIGO_DIAS_GRACIA}/valores`)
      .flush({ codigo: 'PARAMETRO_NO_EDITABLE', mensaje: 'Este parámetro lo fija la plataforma y no admite valores por cliente' }, { status: 409, statusText: 'Conflict' });

    const error = await respuesta.catch((motivo: unknown) => motivo);
    expect(error).toBeInstanceOf(ErrorAdmin);
    expect(error).toMatchObject({ codigo: 'PARAMETRO_NO_EDITABLE', message: 'Este parámetro lo fija la plataforma y no admite valores por cliente', estado: 409 });
  });
});
