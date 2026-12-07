import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { COMPROBANTE_ID } from '../../testing/comprobante-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { AccionesComprobanteCliente } from './acciones-comprobante.cliente';

const URL_COMPROBANTE = `${API_URL}/fe/comprobantes/${COMPROBANTE_ID}`;

describe('AccionesComprobanteCliente', () => {
  let cliente: AccionesComprobanteCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(AccionesComprobanteCliente);
  });

  afterEach(() => http.verify());

  it('solicitarBaja hace POST con el motivo', async () => {
    const baja = cliente.solicitarBaja(COMPROBANTE_ID, 'Error en el monto');
    const peticion = http.expectOne({ method: 'POST', url: `${URL_COMPROBANTE}/baja` });
    expect(peticion.request.body).toEqual({ motivo: 'Error en el monto' });
    peticion.flush({}, { status: 202, statusText: 'Accepted' });
    await expect(baja).resolves.toBeUndefined();
  });

  it('PLAZO_BAJA_VENCIDO sale como ErrorFe con el texto de la NC 01', async () => {
    const baja = cliente.solicitarBaja(COMPROBANTE_ID, 'Error en el monto');
    http.expectOne(`${URL_COMPROBANTE}/baja`).flush({ codigo: 'PLAZO_BAJA_VENCIDO', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });

    await expect(baja).rejects.toMatchObject({
      codigo: 'PLAZO_BAJA_VENCIDO',
      message: 'El plazo para dar de baja venció. Emita una nota de crédito tipo 01.',
    });
  });

  it('urlRepresentacion pide el A4 y devuelve la URL firmada; COMPROBANTE_RECHAZADO trae su texto', async () => {
    const url = cliente.urlRepresentacion(COMPROBANTE_ID);
    const peticion = http.expectOne((candidata) => candidata.url === `${URL_COMPROBANTE}/representacion`);
    expect(peticion.request.params.get('formato')).toBe('A4');
    peticion.flush({ url: 'https://x/pdf', expira_en: '2026-12-07T15:00:00.000Z' });
    expect(await url).toEqual({ url: 'https://x/pdf', expiraEn: '2026-12-07T15:00:00.000Z' });

    const rechazado = cliente.urlRepresentacion(COMPROBANTE_ID);
    http
      .expectOne((candidata) => candidata.url === `${URL_COMPROBANTE}/representacion`)
      .flush({ codigo: 'COMPROBANTE_RECHAZADO', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await expect(rechazado).rejects.toMatchObject({ message: 'El comprobante fue rechazado por SUNAT y no tiene representación impresa.' });
  });
});
