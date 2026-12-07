import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { COMPROBANTE_ID, respuestaDetalleDePrueba } from '../../testing/comprobante-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import type { FiltroMonitor } from '../models/filtro-monitor';
import { MonitorCliente } from './monitor.cliente';

const URL_MONITOR = `${API_URL}/fe/monitor/comprobantes`;
const URL_COMPROBANTE = `${URL_MONITOR}/${COMPROBANTE_ID}`;
const FILTRO: FiltroMonitor = { desde: '2026-12-01', hasta: '2026-12-07', sucursalId: 's-1', estado: 'RECHAZADO', soloVencidos: true, pagina: 2 };

describe('MonitorCliente', () => {
  let cliente: MonitorCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(MonitorCliente);
  });

  afterEach(() => http.verify());

  it('listar manda los filtros con los nombres de la API y 50 por página', async () => {
    const lista = cliente.listar(FILTRO);
    const peticion = http.expectOne((candidata) => candidata.url === URL_MONITOR);
    expect(peticion.request.params.toString()).toBe(
      'fecha_desde=2026-12-01&fecha_hasta=2026-12-07&sucursal_id=s-1&estado=RECHAZADO&vencido=true&pagina=2&tamano=50',
    );
    peticion.flush({ items: [], total: 0 });
    expect(await lista).toEqual({ items: [], total: 0 });
  });

  it('totales no manda el filtro de estado y completa con 0', async () => {
    const totales = cliente.totales(FILTRO);
    const peticion = http.expectOne((candidata) => candidata.url === `${URL_MONITOR}/totales`);
    expect(peticion.request.params.has('estado')).toBe(false);
    expect(peticion.request.params.has('pagina')).toBe(false);
    peticion.flush({ RECHAZADO: 3 });
    expect(await totales).toMatchObject({ RECHAZADO: 3, ACEPTADO: 0 });
  });

  it('detalle mapea; un 404 sale como ErrorFe con su texto', async () => {
    const detalle = cliente.detalle(COMPROBANTE_ID);
    http.expectOne(URL_COMPROBANTE).flush(respuestaDetalleDePrueba());
    expect(await detalle).toMatchObject({ id: COMPROBANTE_ID, tieneCdr: false });

    const noEncontrado = cliente.detalle(COMPROBANTE_ID);
    http.expectOne(URL_COMPROBANTE).flush({ codigo: 'COMPROBANTE_NO_ENCONTRADO', mensaje: 'x' }, { status: 404, statusText: 'Not Found' });
    await expect(noEncontrado).rejects.toMatchObject({ codigo: 'COMPROBANTE_NO_ENCONTRADO', message: 'El comprobante no existe o no está a su alcance.' });
  });

  it('reenviar hace POST a /reenvio; un 422 trae el texto del rechazado', async () => {
    const encolado = cliente.reenviar(COMPROBANTE_ID);
    const peticion = http.expectOne({ method: 'POST', url: `${URL_COMPROBANTE}/reenvio` });
    peticion.flush({ comprobante_id: COMPROBANTE_ID, intentos: 2 }, { status: 202, statusText: 'Accepted' });
    await expect(encolado).resolves.toBeUndefined();

    const rechazado = cliente.reenviar(COMPROBANTE_ID);
    http
      .expectOne(`${URL_COMPROBANTE}/reenvio`)
      .flush({ codigo: 'COMPROBANTE_RECHAZADO_NO_REENVIABLE', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
    await expect(rechazado).rejects.toMatchObject({ message: 'Un comprobante rechazado no se reenvía; emita uno nuevo corregido.' });
  });

  it.each(['xml', 'cdr'] as const)('urlArchivo %s devuelve la URL firmada', async (archivo) => {
    const url = cliente.urlArchivo(COMPROBANTE_ID, archivo);
    http.expectOne(`${URL_COMPROBANTE}/${archivo}`).flush({ url: 'https://x/firmada', expira_en: '2026-12-07T15:00:00.000Z' });
    expect(await url).toEqual({ url: 'https://x/firmada', expiraEn: '2026-12-07T15:00:00.000Z' });
  });

  it('exportar pide el blob con el filtro de estado, sin aviso global, y toma el nombre de Content-Disposition', async () => {
    const exportado = cliente.exportar(FILTRO);
    const peticion = http.expectOne((candidata) => candidata.url === `${URL_MONITOR}/exportacion`);
    expect(peticion.request.params.get('estado')).toBe('RECHAZADO');
    expect(peticion.request.params.has('pagina')).toBe(false);
    expect(peticion.request.responseType).toBe('blob');
    expect(peticion.request.context.get(OMITIR_AVISO_ERROR)).toBe(true);
    peticion.flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="comprobantes-20261201-20261207.xlsx"' } });
    expect((await exportado).nombre).toBe('comprobantes-20261201-20261207.xlsx');
  });

  it('exportar: el 422 llega como Blob y sale como ErrorFe con el mensaje de acortar el rango', async () => {
    const exportado = cliente.exportar(FILTRO);
    const cuerpo = new Blob([JSON.stringify({ codigo: 'EXPORTACION_DEMASIADO_GRANDE', mensaje: 'x' })], { type: 'application/json' });
    http.expectOne((candidata) => candidata.url === `${URL_MONITOR}/exportacion`).flush(cuerpo, { status: 422, statusText: 'Unprocessable Entity' });

    await expect(exportado).rejects.toMatchObject({
      codigo: 'EXPORTACION_DEMASIADO_GRANDE',
      message: 'Hay más de 10 000 comprobantes con estos filtros. Acorte el rango.',
    });
  });
});
