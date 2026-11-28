import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../testing/catalogos-de-prueba';
import { API_URL } from '../../testing/http-de-prueba';
import { URL_SERIES } from '../../testing/series-de-prueba';
import { CambioEstadoSerieService } from './cambio-estado-serie.service';

const B002 = { id: 'serie-b002', serie: 'B002', tipo: 'BOLETA' as const };
const TICKET = { id: 'serie-a', serie: 'A', tipo: 'TICKET' as const };
const MODIFICADO_EN = '2026-11-28T10:00:00.000Z';
const URL_ESTADO_B002 = `${URL_SERIES}/serie-b002/estado`;

describe('CambioEstadoSerieService (spec 60, TR-RNF-021)', () => {
  let servicio: CambioEstadoSerieService;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;

  beforeEach(() => {
    avisos = crearDobleAvisos();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: AvisosService, useValue: avisos },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(CambioEstadoSerieService);
  });

  afterEach(() => http.verify());

  const responderEstado = (url: string, activa: boolean, cambiado = true) =>
    http.expectOne({ method: 'PUT', url }).flush({ id: url.split('/').at(-2), activa, modificado_en: MODIFICADO_EN, cambiado });
  const esperarPut = () => new Promise((resolver) => setTimeout(resolver));

  it('activar no pide confirmación, envía activa: true y avisa el éxito', async () => {
    const resultado = servicio.cambiar(B002, true);
    responderEstado(URL_ESTADO_B002, true);

    await expect(resultado).resolves.toEqual({ tipo: 'cambiado', estado: { id: 'serie-b002', activa: true, modificadoEn: MODIFICADO_EN, cambiado: true } });
    expect(avisos.confirmarDestructiva).not.toHaveBeenCalled();
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Serie B002 activada');
  });

  it('inactivar un comprobante pide confirmación destructiva con el texto de la caja', async () => {
    const resultado = servicio.cambiar(B002, false);
    await esperarPut();
    const pedido = http.expectOne({ method: 'PUT', url: URL_ESTADO_B002 });
    expect(pedido.request.body).toEqual({ activa: false });
    pedido.flush({ id: 'serie-b002', activa: false, modificado_en: MODIFICADO_EN, cambiado: true });
    await resultado;

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith({
      titulo: '¿Inactivar la serie B002?',
      texto: 'La caja no podrá emitir comprobantes con esta serie hasta que la actives.',
      textoConfirmar: 'Inactivar',
    });
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Serie B002 inactivada');
  });

  it('inactivar una serie que no es comprobante no añade el texto de la caja', async () => {
    const resultado = servicio.cambiar(TICKET, false);
    await esperarPut();
    responderEstado(`${URL_SERIES}/serie-a/estado`, false);
    await resultado;

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Inactivar la serie A?', texto: undefined }));
  });

  it('si no confirma, no llama a la API', async () => {
    avisos.confirmarDestructiva.mockResolvedValueOnce({ confirmado: false });

    await expect(servicio.cambiar(B002, false)).resolves.toEqual({ tipo: 'cancelado' });
  });

  it('con cambiado: false actualiza sin aviso (otra persona ya lo cambió)', async () => {
    const resultado = servicio.cambiar(B002, true);
    responderEstado(URL_ESTADO_B002, true, false);

    await expect(resultado).resolves.toMatchObject({ tipo: 'cambiado', estado: { activa: true, cambiado: false } });
    expect(avisos.toast).not.toHaveBeenCalled();
  });

  it('un 403 ACTOR_SIN_ALCANCE avisa que no tiene alcance sobre la sucursal', async () => {
    const resultado = servicio.cambiar(B002, true);
    http.expectOne(URL_ESTADO_B002).flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'Fuera de alcance' }, { status: 403, statusText: 'Forbidden' });

    await expect(resultado).resolves.toEqual({ tipo: 'fallido' });
    expect(avisos.toast).toHaveBeenCalledWith('error', 'No tienes alcance sobre la sucursal de esta serie');
  });

  it('un 404 SERIE_NO_ENCONTRADA avisa que ya no existe', async () => {
    const resultado = servicio.cambiar(B002, true);
    http.expectOne(URL_ESTADO_B002).flush({ codigo: 'SERIE_NO_ENCONTRADA', mensaje: 'La serie no existe' }, { status: 404, statusText: 'Not Found' });

    await expect(resultado).resolves.toEqual({ tipo: 'no-existe' });
    expect(avisos.toast).toHaveBeenCalledWith('error', 'La serie ya no existe');
  });
});
