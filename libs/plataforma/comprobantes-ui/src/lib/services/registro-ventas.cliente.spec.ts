import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import type { SolicitudRegistroVentas } from '../models/registro-ventas';
import { RegistroVentasCliente } from './registro-ventas.cliente';

const URL_REGISTRO = `${API_URL}/fe/registro-ventas`;
const SOLICITUD: SolicitudRegistroVentas = { empresaId: 'e-1', periodo: '2026-11', formato: 'SIRE_TXT' };

function cuerpoJson(codigo: string): Blob {
  return new Blob([JSON.stringify({ codigo, mensaje: 'x' })], { type: 'application/json' });
}

describe('RegistroVentasCliente', () => {
  let cliente: RegistroVentasCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(RegistroVentasCliente);
  });

  afterEach(() => http.verify());

  it('pide el blob con los parámetros de la API, sin aviso global, y toma el nombre de Content-Disposition', async () => {
    const descargado = cliente.descargar(SOLICITUD);
    const peticion = http.expectOne((candidata) => candidata.url === URL_REGISTRO);
    expect(peticion.request.params.toString()).toBe('empresa_id=e-1&periodo=2026-11&formato=SIRE_TXT');
    expect(peticion.request.responseType).toBe('blob');
    expect(peticion.request.context.get(OMITIR_AVISO_ERROR)).toBe(true);
    peticion.flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="LE20611122233202611001404000211112.txt"' } });
    expect((await descargado).nombre).toBe('LE20611122233202611001404000211112.txt');
  });

  it('sin Content-Disposition, nombra el archivo con el periodo y la extensión del formato', async () => {
    const descargado = cliente.descargar({ ...SOLICITUD, formato: 'XLSX' });
    http.expectOne((candidata) => candidata.url === URL_REGISTRO).flush(new Blob(['x']));
    expect((await descargado).nombre).toBe('registro-ventas-2026-11.xlsx');
  });

  it('el 422 llega como Blob y sale como ErrorFe con el mensaje del registro, no el del monitor', async () => {
    const descargado = cliente.descargar(SOLICITUD);
    http
      .expectOne((candidata) => candidata.url === URL_REGISTRO)
      .flush(cuerpoJson('EXPORTACION_DEMASIADO_GRANDE'), { status: 422, statusText: 'Unprocessable Entity' });

    await expect(descargado).rejects.toMatchObject({
      codigo: 'EXPORTACION_DEMASIADO_GRANDE',
      estado: 422,
      message:
        'El periodo tiene más de 10 000 comprobantes y no se puede descargar desde aquí. Pida el registro por otra vía mientras llega la exportación en segundo plano.',
    });
  });

  it('el 503 de auditoría sale con su mensaje', async () => {
    const descargado = cliente.descargar(SOLICITUD);
    http
      .expectOne((candidata) => candidata.url === URL_REGISTRO)
      .flush(cuerpoJson('AUDITORIA_NO_DISPONIBLE'), { status: 503, statusText: 'Service Unavailable' });

    await expect(descargado).rejects.toMatchObject({ message: 'No se pudo registrar la descarga en la auditoría. Intente en unos minutos.' });
  });

  it('un código sin texto propio del registro conserva el del mapa general', async () => {
    const descargado = cliente.descargar(SOLICITUD);
    http.expectOne((candidata) => candidata.url === URL_REGISTRO).flush(cuerpoJson('MFA_REQUERIDA'), { status: 401, statusText: 'Unauthorized' });

    await expect(descargado).rejects.toMatchObject({ codigo: 'MFA_REQUERIDA', estado: 401 });
  });
});
