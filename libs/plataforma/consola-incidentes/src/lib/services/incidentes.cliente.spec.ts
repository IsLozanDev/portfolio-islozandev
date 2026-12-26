import { HttpHeaders } from '@angular/common/http';
import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { ErrorIncidente } from '../models/error-incidente';
import type { IncidenteDetalleDto } from '../models/incidente';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { IncidentesCliente } from './incidentes.cliente';

const URL_INCIDENTES = `${API_URL}/aud/incidentes`;
const DETALLE: IncidenteDetalleDto = {
  id: 'i-1',
  codigo: 'INC-2026-0001',
  estado: 'ABIERTO',
  origen: 'MANUAL',
  fecha_conocimiento: '2026-10-10T14:00:00.000Z',
  vence_en: '2026-10-12T14:00:00.000Z',
  horas_restantes: 18,
  tenants_afectados: 1,
  creado_en: '2026-10-10T15:00:00.000Z',
  descripcion: 'Acceso indebido',
  tenants_afectados_ids: ['t-1'],
  categorias_datos: [],
  titulares_estimados: null,
  medidas: null,
  notificado_anpd_en: null,
  justificacion_tardia: null,
  motivo_descarte: null,
  alertas: [],
  version: 1,
};

describe('IncidentesCliente', () => {
  let http: HttpTestingController;
  let cliente: IncidentesCliente;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(IncidentesCliente);
  });

  afterEach(() => http.verify());

  it('lista con estado, página y tamaño, y mapea las filas', async () => {
    const promesa = cliente.listar({ estado: 'ABIERTO', pagina: 2, tamano: 20 });
    const peticion = http.expectOne((candidata) => candidata.url === URL_INCIDENTES);
    expect(peticion.request.params.toString()).toBe('pagina=2&tamano=20&estado=ABIERTO');
    peticion.flush({ items: [DETALLE], total: 21 });

    const pagina = await promesa;
    expect(pagina.total).toBe(21);
    expect(pagina.items[0].venceEn?.toISOString()).toBe('2026-10-12T14:00:00.000Z');
  });

  it('sin estado no manda el filtro', async () => {
    const promesa = cliente.listar({ estado: null, pagina: 1, tamano: 20 });
    const peticion = http.expectOne((candidata) => candidata.url === URL_INCIDENTES);
    expect(peticion.request.params.has('estado')).toBe(false);
    peticion.flush({ items: [], total: 0 });
    await promesa;
  });

  it('los activos piden BORRADOR y ABIERTO con el tamaño máximo y los juntan', async () => {
    const promesa = cliente.listarActivos();
    const peticiones = http.match((candidata) => candidata.url === URL_INCIDENTES);
    expect(peticiones.map((peticion) => peticion.request.params.toString())).toEqual(['pagina=1&tamano=100&estado=BORRADOR', 'pagina=1&tamano=100&estado=ABIERTO']);
    peticiones[0].flush({ items: [{ ...DETALLE, id: 'b-1', estado: 'BORRADOR' }], total: 1 });
    peticiones[1].flush({ items: [DETALLE], total: 1 });

    expect((await promesa).map((incidente) => incidente.id)).toEqual(['b-1', 'i-1']);
  });

  it('las acciones van a su ruta, sin el aviso global de error', async () => {
    const conocido = new Date('2026-10-10T14:00:00.000Z');
    const acciones: [Promise<unknown>, string, string, unknown][] = [
      [cliente.confirmar('i-1', { fechaConocimiento: conocido, descripcion: 'd', categoriasDatos: [], titularesEstimados: null, medidas: null }), 'POST', '/i-1/confirmacion', { fecha_conocimiento: '2026-10-10T14:00:00.000Z', descripcion: 'd', categorias_datos: [], titulares_estimados: null, medidas: null }],
      [cliente.descartar('i-1', 'Sin datos personales'), 'POST', '/i-1/descarte', { motivo: 'Sin datos personales' }],
      [cliente.actualizarMedidas('i-1', { categoriasDatos: ['Salud'], titularesEstimados: 3, medidas: 'm' }), 'PUT', '/i-1/medidas', { categorias_datos: ['Salud'], titulares_estimados: 3, medidas: 'm' }],
      [cliente.notificarAnpd('i-1', { notificadoEn: conocido, justificacion: 'tarde' }), 'POST', '/i-1/notificacion-anpd', { notificado_en: '2026-10-10T14:00:00.000Z', justificacion: 'tarde' }],
      [cliente.cerrar('i-1'), 'POST', '/i-1/cierre', {}],
    ];
    for (const [, metodo, ruta, cuerpo] of acciones) {
      const peticion = http.expectOne({ method: metodo, url: URL_INCIDENTES + ruta });
      expect(peticion.request.body).toEqual(cuerpo);
      expect(peticion.request.context.get(OMITIR_AVISO_ERROR)).toBe(true);
      peticion.flush(DETALLE);
    }
    await Promise.all(acciones.map(([promesa]) => promesa));
  });

  it('un 409 sale como ErrorIncidente de conflicto y un 422 con su campo', async () => {
    const conflicto = cliente.cerrar('i-1');
    http.expectOne(`${URL_INCIDENTES}/i-1/cierre`).flush({ codigo: 'CONFLICTO_VERSION', mensaje: 'Cambió' }, { status: 409, statusText: 'Conflict' });
    const tardia = cliente.notificarAnpd('i-1', { notificadoEn: new Date(), justificacion: null });
    http
      .expectOne(`${URL_INCIDENTES}/i-1/notificacion-anpd`)
      .flush({ codigo: 'JUSTIFICACION_TARDIA_REQUERIDA', mensaje: 'Falta la justificación' }, { status: 422, statusText: 'Unprocessable Entity' });

    const errorConflicto = await conflicto.catch((error: unknown) => error);
    const errorTardia = await tardia.catch((error: unknown) => error);
    expect(errorConflicto).toBeInstanceOf(ErrorIncidente);
    expect((errorConflicto as ErrorIncidente).esConflicto).toBe(true);
    expect([(errorTardia as ErrorIncidente).campo, (errorTardia as ErrorIncidente).message]).toEqual(['justificacion', 'Falta la justificación']);
  });

  it('el informe toma el nombre de Content-Disposition, o el de la API si no se puede leer', async () => {
    const conCabecera = cliente.descargarInforme('i-1', 'INC-2026-0001');
    http
      .expectOne(`${URL_INCIDENTES}/i-1/informe`)
      .flush(new Blob(['xlsx']), { headers: new HttpHeaders({ 'Content-Disposition': 'attachment; filename="informe-anpd-INC-2026-0001.xlsx"' }) });
    const sinCabecera = cliente.descargarInforme('i-1', 'INC-2026-0002');
    http.expectOne(`${URL_INCIDENTES}/i-1/informe`).flush(new Blob(['xlsx']));

    expect((await conCabecera).nombre).toBe('informe-anpd-INC-2026-0001.xlsx');
    expect((await sinCabecera).nombre).toBe('informe-anpd-INC-2026-0002.xlsx');
  });
});
