import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { filaDetalleSerie, URL_SERIES } from '../../testing/series-de-prueba';
import type { NuevaSerie } from '../models/serie';
import { AltaSeriesService } from './alta-series.service';

const F003: NuevaSerie = {
  empresaId: 'e-sabores',
  sucursalId: 's-cayma',
  unidadId: null,
  tipo: 'FACTURA',
  serie: 'F003',
  digitos: 8,
  reinicio: 'NUNCA',
  ultimoNumero: 120,
};
const DUPLICADA = { codigo: 'SERIE_DUPLICADA', mensaje: 'Ya existe' };
const esperar = () => new Promise((resolver) => setTimeout(resolver));

describe('AltaSeriesService (spec 60)', () => {
  let servicio: AltaSeriesService;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    servicio = TestBed.inject(AltaSeriesService);
  });

  afterEach(() => http.verify());

  async function responderEnOrden(respuestas: ({ estado: number; cuerpo: object } | 'creada')[]): Promise<unknown[]> {
    const cuerpos: unknown[] = [];
    for (const respuesta of respuestas) {
      await esperar();
      const pedido = http.expectOne({ method: 'POST', url: URL_SERIES });
      cuerpos.push(pedido.request.body);
      if (respuesta === 'creada') pedido.flush(filaDetalleSerie({ tipo: pedido.request.body.tipo, serie: 'F003' }));
      else pedido.flush(respuesta.cuerpo, { status: respuesta.estado, statusText: 'Error' });
    }
    return cuerpos;
  }

  it('sin notas hace un solo POST', async () => {
    const resultado = servicio.crear(F003, false);
    await responderEnOrden(['creada']);

    await expect(resultado).resolves.toMatchObject({ notas: [] });
  });

  it('con notas hace tres POST en serie: la principal y luego NC y ND en 0, con el mismo código y ámbito', async () => {
    const resultado = servicio.crear(F003, true);
    const cuerpos = await responderEnOrden(['creada', 'creada', 'creada']);

    expect(cuerpos.map((cuerpo) => [(cuerpo as { tipo: string }).tipo, (cuerpo as { serie: string }).serie, (cuerpo as { ultimo_numero: number }).ultimo_numero])).toEqual([
      ['FACTURA', 'F003', 120],
      ['NOTA_CREDITO', 'F003', 0],
      ['NOTA_DEBITO', 'F003', 0],
    ]);
    await expect(resultado).resolves.toMatchObject({
      notas: [
        { tipo: 'NOTA_CREDITO', estado: 'creada' },
        { tipo: 'NOTA_DEBITO', estado: 'creada' },
      ],
    });
  });

  it('un 409 en la ND cuenta como «ya existía» y no anula las otras', async () => {
    const resultado = servicio.crear(F003, true);
    await responderEnOrden(['creada', 'creada', { estado: 409, cuerpo: DUPLICADA }]);

    await expect(resultado).resolves.toMatchObject({
      principal: { serie: 'F003' },
      notas: [
        { tipo: 'NOTA_CREDITO', estado: 'creada' },
        { tipo: 'NOTA_DEBITO', estado: 'ya-existia' },
      ],
    });
  });

  it('otro error en una nota se informa con su mensaje y sigue con la siguiente', async () => {
    const resultado = servicio.crear(F003, true);
    await responderEnOrden(['creada', { estado: 403, cuerpo: { codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'Sin alcance' } }, 'creada']);

    await expect(resultado).resolves.toMatchObject({
      notas: [
        { tipo: 'NOTA_CREDITO', estado: 'error', mensaje: 'Sin alcance' },
        { tipo: 'NOTA_DEBITO', estado: 'creada' },
      ],
    });
  });

  it('un 409 en la principal lanza el error y no intenta las notas', async () => {
    const resultado = servicio.crear(F003, true);
    const fallo = resultado.catch((error: unknown) => error);
    await responderEnOrden([{ estado: 409, cuerpo: DUPLICADA }]);

    await expect(fallo).resolves.toMatchObject({ codigo: 'SERIE_DUPLICADA' });
  });
});
