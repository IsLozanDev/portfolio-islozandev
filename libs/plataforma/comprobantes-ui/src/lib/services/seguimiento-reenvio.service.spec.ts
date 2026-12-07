import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { COMPROBANTE_ID, respuestaDetalleDePrueba } from '../../testing/comprobante-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import type { EstadoComprobante } from '../models/estado-comprobante';
import {
  INTERVALO_SEGUIMIENTO_REENVIO_MS,
  MAXIMO_CONSULTAS_REENVIO,
  SeguimientoReenvioService,
  type EstadoSeguimientoReenvio,
} from './seguimiento-reenvio.service';

const URL_DETALLE = `${API_URL}/fe/monitor/comprobantes/${COMPROBANTE_ID}`;

describe('SeguimientoReenvioService', () => {
  let servicio: SeguimientoReenvioService;
  let http: HttpTestingController;
  let estados: EstadoSeguimientoReenvio[];
  let terminado: boolean;

  const responder = (estado: EstadoComprobante) => http.expectOne(URL_DETALLE).flush(respuestaDetalleDePrueba({ estado }));
  const avanzarUnIntervalo = () => vi.advanceTimersByTime(INTERVALO_SEGUIMIENTO_REENVIO_MS);
  const seguir = () =>
    servicio.seguir(COMPROBANTE_ID, 'PENDIENTE_ENVIO').subscribe({
      next: (estado) => estados.push(estado),
      complete: () => (terminado = true),
    });

  beforeEach(() => {
    vi.useFakeTimers();
    http = prepararHttpDePrueba();
    servicio = TestBed.inject(SeguimientoReenvioService);
    estados = [];
    terminado = false;
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('consulta cada 5 s (la primera a los 5 s) y para cuando el estado cambia', () => {
    seguir();
    http.expectNone(URL_DETALLE);
    avanzarUnIntervalo();
    responder('PENDIENTE_ENVIO');
    avanzarUnIntervalo();
    responder('ACEPTADO');

    expect(estados.map(({ detalle, consulta }) => [detalle.estado, consulta])).toEqual([
      ['PENDIENTE_ENVIO', 1],
      ['ACEPTADO', 2],
    ]);
    expect(estados.at(-1)?.agotado).toBe(false);
    expect(terminado).toBe(true);
    avanzarUnIntervalo();
    http.expectNone(URL_DETALLE);
  });

  it('a las 12 consultas para y marca agotado si sigue pendiente', () => {
    seguir();
    for (let consulta = 0; consulta < MAXIMO_CONSULTAS_REENVIO; consulta++) {
      avanzarUnIntervalo();
      responder('PENDIENTE_ENVIO');
    }

    expect(estados).toHaveLength(MAXIMO_CONSULTAS_REENVIO);
    expect(estados.filter(({ agotado }) => agotado)).toHaveLength(1);
    expect(estados.at(-1)?.agotado).toBe(true);
    expect(terminado).toBe(true);
    avanzarUnIntervalo();
    http.expectNone(URL_DETALLE);
  });

  it('al desuscribirse no quedan consultas', () => {
    const suscripcion = seguir();
    avanzarUnIntervalo();
    responder('PENDIENTE_ENVIO');
    suscripcion.unsubscribe();
    avanzarUnIntervalo();
    http.expectNone(URL_DETALLE);
  });
});
