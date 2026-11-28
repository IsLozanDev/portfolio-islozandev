import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { ErrorAdmin } from '../models/error-admin';
import { SeriesCliente } from './series.cliente';

const FILA_B002 = {
  id: 'serie-b002',
  empresa_id: 'e-sabores',
  empresa_nombre: 'Sabores SAC',
  sucursal_id: 's-cayma',
  sucursal_nombre: 'Cayma',
  unidad_id: null,
  unidad_nombre: null,
  tipo: 'BOLETA',
  serie: 'B002',
  digitos: 8,
  reinicio: 'NUNCA',
  ultimo_numero: 124,
  periodo: null,
  activa: true,
  siguiente_formateado: 'B002-00000125',
};

const B002 = {
  id: 'serie-b002',
  empresaId: 'e-sabores',
  empresaNombre: 'Sabores SAC',
  sucursalId: 's-cayma',
  sucursalNombre: 'Cayma',
  unidadId: null,
  unidadNombre: null,
  tipo: 'BOLETA',
  serie: 'B002',
  digitos: 8,
  reinicio: 'NUNCA',
  ultimoNumero: 124,
  periodo: null,
  activa: true,
  siguienteFormateado: 'B002-00000125',
};

const AUDITORIA_RESPUESTA = {
  creado_por: 'u-ana',
  creado_en: '2026-11-27T15:00:00.000Z',
  modificado_por: 'u-luis',
  modificado_en: '2026-11-28T10:00:00.000Z',
};

const AUDITORIA = {
  creadoPor: 'u-ana',
  creadoEn: '2026-11-27T15:00:00.000Z',
  modificadoPor: 'u-luis',
  modificadoEn: '2026-11-28T10:00:00.000Z',
};

describe('SeriesCliente', () => {
  let cliente: SeriesCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(SeriesCliente);
  });

  afterEach(() => http.verify());

  it('listar manda empresa, sucursal, tipo y estado como parámetros y mapea a camelCase', async () => {
    const respuesta = cliente.listar({ empresaId: 'e-sabores', sucursalId: 's-cayma', tipo: 'BOLETA', activa: false });

    const peticion = http.expectOne((solicitud) => solicitud.url === `${API_URL}/seq/series`);
    expect(peticion.request.params.toString()).toBe('empresa_id=e-sabores&sucursal_id=s-cayma&tipo=BOLETA&activa=false');
    peticion.flush([FILA_B002]);

    await expect(respuesta).resolves.toEqual([B002]);
  });

  it('listar sin filtros no manda parámetros', async () => {
    const respuesta = cliente.listar({});

    const peticion = http.expectOne((solicitud) => solicitud.url === `${API_URL}/seq/series`);
    expect(peticion.request.params.keys()).toEqual([]);
    peticion.flush([]);

    await expect(respuesta).resolves.toEqual([]);
  });

  it('consultar pide GET /seq/series/:id con la auditoría', async () => {
    const respuesta = cliente.consultar('serie-b002');

    http.expectOne(`${API_URL}/seq/series/serie-b002`).flush({ ...FILA_B002, ...AUDITORIA_RESPUESTA });

    await expect(respuesta).resolves.toEqual({ ...B002, ...AUDITORIA });
  });

  it('crear envía POST en snake_case y devuelve la serie releída', async () => {
    const respuesta = cliente.crear({
      empresaId: 'e-sabores',
      sucursalId: 's-cayma',
      unidadId: null,
      tipo: 'BOLETA',
      serie: 'B002',
      digitos: 8,
      reinicio: 'NUNCA',
      ultimoNumero: 0,
    });

    const peticion = http.expectOne(`${API_URL}/seq/series`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({
      empresa_id: 'e-sabores',
      sucursal_id: 's-cayma',
      unidad_id: null,
      tipo: 'BOLETA',
      serie: 'B002',
      digitos: 8,
      reinicio: 'NUNCA',
      ultimo_numero: 0,
    });
    peticion.flush({ ...FILA_B002, ultimo_numero: 0, siguiente_formateado: 'B002-00000001', ...AUDITORIA_RESPUESTA });

    await expect(respuesta).resolves.toMatchObject({ serie: 'B002', ultimoNumero: 0, siguienteFormateado: 'B002-00000001' });
  });

  it('cambiarEstado envía PUT /seq/series/:id/estado y devuelve si cambió', async () => {
    const respuesta = cliente.cambiarEstado('serie-b002', false);

    const peticion = http.expectOne(`${API_URL}/seq/series/serie-b002/estado`);
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({ activa: false });
    peticion.flush({ id: 'serie-b002', activa: false, modificado_en: '2026-11-28T10:00:00.000Z', cambiado: false });

    await expect(respuesta).resolves.toEqual({ id: 'serie-b002', activa: false, modificadoEn: '2026-11-28T10:00:00.000Z', cambiado: false });
  });

  it('un 403 ACTOR_SIN_ALCANCE sale como ErrorAdmin con el código, el mensaje y el estado', async () => {
    const respuesta = cliente.cambiarEstado('serie-b002', true);

    http
      .expectOne(`${API_URL}/seq/series/serie-b002/estado`)
      .flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'Sin alcance sobre la sucursal' }, { status: 403, statusText: 'Forbidden' });

    const error = await respuesta.catch((motivo: unknown) => motivo);
    expect(error).toBeInstanceOf(ErrorAdmin);
    expect(error).toMatchObject({ codigo: 'ACTOR_SIN_ALCANCE', message: 'Sin alcance sobre la sucursal', estado: 403 });
  });
});
