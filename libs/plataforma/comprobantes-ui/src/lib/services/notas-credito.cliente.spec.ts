import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { COMPROBANTE_ID } from '../../testing/comprobante-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import type { SolicitudNotaCredito } from '../models/nota-credito';
import { NotasCreditoCliente } from './notas-credito.cliente';

const URL_NOTAS = `${API_URL}/fe/comprobantes/${COMPROBANTE_ID}/notas-credito`;
const CLAVE = '0193f3a0-0000-7000-8000-00000000c1a0';
const NOTA_ID = '0193f3a0-0000-7000-8000-000000000777';
const DEVOLUCION: SolicitudNotaCredito = {
  tipoNota: '07',
  motivo: 'Devolución de 2 pisco sour',
  serie: null,
  lineas: [{ codigo: null, descripcion: 'Pisco sour', unidad: 'NIU', cantidad: '2', valorUnitario: '22.0000', afectacionIgv: '10' }],
};

describe('NotasCreditoCliente', () => {
  let cliente: NotasCreditoCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(NotasCreditoCliente);
  });

  afterEach(() => http.verify());

  it('POST con la Idempotency-Key y el cuerpo del 54; devuelve el id y el número de la nota', async () => {
    const emision = cliente.emitirNotaCredito(COMPROBANTE_ID, DEVOLUCION, CLAVE);
    const peticion = http.expectOne({ method: 'POST', url: URL_NOTAS });

    expect(peticion.request.headers.get('Idempotency-Key')).toBe(CLAVE);
    expect(peticion.request.body).toEqual({
      tipo_nota: '07',
      motivo: 'Devolución de 2 pisco sour',
      lineas: [{ descripcion: 'Pisco sour', unidad: 'NIU', cantidad: '2', valor_unitario: '22.0000', afectacion_igv: '10' }],
    });
    peticion.flush({ comprobante_id: NOTA_ID, serie: 'FC01', numero: 12, numero_formateado: 'FC01-00000012', estado: 'PENDIENTE_ENVIO' }, { status: 201, statusText: 'Created' });

    expect(await emision).toEqual({ comprobanteId: NOTA_ID, numero: 'FC01-00000012' });
  });

  it('un 422 sale como ErrorFe con el código, el estado y el texto en español', async () => {
    const emision = cliente.emitirNotaCredito(COMPROBANTE_ID, DEVOLUCION, CLAVE);
    http.expectOne(URL_NOTAS).flush({ codigo: 'SERIE_AMBIGUA', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });

    await expect(emision).rejects.toMatchObject({
      codigo: 'SERIE_AMBIGUA',
      estado: 422,
      message: 'La sucursal tiene varias series de notas de crédito. Escriba la serie.',
    });
  });

  it('un error de red sale con estado 0, para que el panel reuse la clave', async () => {
    const emision = cliente.emitirNotaCredito(COMPROBANTE_ID, DEVOLUCION, CLAVE);
    http.expectOne(URL_NOTAS).error(new ProgressEvent('error'), { status: 0 });

    await expect(emision).rejects.toMatchObject({ estado: 0 });
  });
});
