import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { ErrorCms } from '../models/error-cms';
import { UbicacionesCliente } from './ubicaciones.cliente';

const URL_BUSQUEDAS = `${API_URL}/cms/ubicaciones/busquedas`;
const LA_MAR = { nombre: '1234, Avenida La Mar, Miraflores, Lima, Perú', latitud: -12.116583, longitud: -77.043215 };

describe('UbicacionesCliente (spec 84h)', () => {
  let cliente: UbicacionesCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(UbicacionesCliente);
  });

  afterEach(() => http.verify());

  it('manda la dirección en el cuerpo de un POST, sin el modal de errores del shell, y devuelve los resultados', async () => {
    const busqueda = cliente.buscar('Av. La Mar 1234, Miraflores');
    const peticion = http.expectOne({ method: 'POST', url: URL_BUSQUEDAS });
    expect(peticion.request.body).toEqual({ direccion: 'Av. La Mar 1234, Miraflores' });
    expect(peticion.request.context.get(OMITIR_AVISO_ERROR)).toBe(true);
    peticion.flush({ resultados: [LA_MAR] });

    expect(await busqueda).toEqual([LA_MAR]);
  });

  it('un 429 sale como ErrorCms con su código y estado', async () => {
    const busqueda = cliente.buscar('Av. La Mar 1234');
    http.expectOne(URL_BUSQUEDAS).flush({ codigo: 'BUSQUEDA_LIMITADA' }, { status: 429, statusText: 'Too Many Requests' });

    await expect(busqueda).rejects.toMatchObject({ constructor: ErrorCms, codigo: 'BUSQUEDA_LIMITADA', estado: 429 });
  });
});
