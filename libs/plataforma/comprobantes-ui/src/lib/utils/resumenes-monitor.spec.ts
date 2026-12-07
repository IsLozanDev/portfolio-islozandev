import { respuestaDetalleDePrueba } from '../../testing/comprobante-de-prueba';
import { aDetalleMonitor } from '../models/comprobante-monitor';
import { ESTADOS_COMPROBANTE } from '../models/estado-comprobante';
import { resumenArchivos, resumenComprobante, resumenEnvios, resumenRespuesta, seccionExpandida } from './resumenes-monitor';

const pendiente = aDetalleMonitor(respuestaDetalleDePrueba());

describe('resúmenes del detalle', () => {
  it.each([
    ['RECHAZADO', 'respuesta'],
    ['ACEPTADO_CON_OBSERVACIONES', 'respuesta'],
    ['PENDIENTE_ENVIO', 'envios'],
    ['ACEPTADO', 'comprobante'],
    ['ENVIADO', 'comprobante'],
    ['ANULADO', 'comprobante'],
  ] as const)('%s expande «%s»', (estado, seccion) => {
    expect(seccionExpandida(estado)).toBe(seccion);
  });

  it('cubre los seis estados', () => {
    expect(ESTADOS_COMPROBANTE.map(seccionExpandida)).toHaveLength(6);
  });

  it('comprobante: «Factura · S/ 236,00 · Cliente SAC»', () => {
    expect(resumenComprobante(pendiente)).toBe('Factura · S/ 236,00 · Cliente SAC');
  });

  it('respuesta: código y descripción, o «Sin respuesta»', () => {
    expect(resumenRespuesta(pendiente)).toBe('Sin respuesta');
    expect(resumenRespuesta({ codigoRespuesta: '2033', descripcionRespuesta: 'El dato ingresado no cumple' })).toBe('2033 · El dato ingresado no cumple');
  });

  it('envíos: con el próximo intento a la hora de Lima, o solo la cantidad', () => {
    expect(resumenEnvios(pendiente)).toBe('2 intentos · próximo 10:45');
    expect(resumenEnvios({ intentosEnvio: pendiente.intentosEnvio.slice(0, 1), proximoIntentoEn: null })).toBe('1 intento');
  });

  it('archivos: lo que falta va como pendiente y el PDF solo con su permiso', () => {
    expect(resumenArchivos({ tieneXml: true, tieneCdr: true }, true)).toBe('XML · CDR · PDF');
    expect(resumenArchivos(pendiente, false)).toBe('XML · CDR pendiente');
  });
});
