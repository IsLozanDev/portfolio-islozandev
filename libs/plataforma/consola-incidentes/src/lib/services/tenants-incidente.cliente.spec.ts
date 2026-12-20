import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { TenantsIncidenteCliente } from './tenants-incidente.cliente';

describe('TenantsIncidenteCliente', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
  });

  afterEach(() => http.verify());

  it('busca una página de 10 y se queda con id, código y nombre', async () => {
    const promesa = TestBed.inject(TenantsIncidenteCliente).buscar('sabores');
    const peticion = http.expectOne((candidata) => candidata.url === `${API_URL}/org/tenants`);
    expect(peticion.request.params.toString()).toBe('q=sabores&pagina=1&tamano=10');
    peticion.flush({ items: [{ id: 't-1', codigo: 'sabores', nombre: 'Sabores', estado: 'ACTIVO' }], total: 1 });

    expect(await promesa).toEqual([{ id: 't-1', codigo: 'sabores', nombre: 'Sabores' }]);
  });
});
