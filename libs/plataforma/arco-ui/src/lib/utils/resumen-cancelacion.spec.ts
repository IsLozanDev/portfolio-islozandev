import { aSolicitudArcoDetalle } from '../models/solicitud-arco';
import { CANCELACION_EJECUTADA_EN, cancelacionCompletaDePrueba, cancelacionConErrorDePrueba, cancelacionDePrueba } from '../../testing/solicitudes-de-prueba';
import { formatearFechaHora } from './formato-arco';
import { ejecutoresEnError, esCancelacionProcedente, resumenCancelacion, textoConteosCancelacion, tieneEjecutorEnError } from './resumen-cancelacion';

describe('resumen de la cancelación ARCO (spec 68b)', () => {
  it('sin ejecutar está pendiente', () => {
    const solicitud = aSolicitudArcoDetalle(cancelacionDePrueba());
    expect([resumenCancelacion(solicitud), tieneEjecutorEnError(solicitud.cancelacion)]).toEqual(['Pendiente', false]);
  });

  it('completa dice cuándo se ejecutó, en hora de Perú', () => {
    expect(resumenCancelacion(aSolicitudArcoDetalle(cancelacionCompletaDePrueba()))).toBe(`Ejecutada el ${formatearFechaHora(new Date(CANCELACION_EJECUTADA_EN))}`);
  });

  it('con errores cuenta los ejecutores que fallaron', () => {
    const solicitud = aSolicitudArcoDetalle(cancelacionConErrorDePrueba());
    expect([resumenCancelacion(solicitud), ejecutoresEnError(solicitud.cancelacion), tieneEjecutorEnError(solicitud.cancelacion)]).toEqual(['1 con error', 1, true]);
  });

  it('solo una CANCELACION que procede pasa por los sistemas', () => {
    expect(esCancelacionProcedente({ derecho: 'CANCELACION', decision: 'PROCEDE' })).toBe(true);
    expect(esCancelacionProcedente({ derecho: 'CANCELACION', decision: 'PROCEDE_PARCIAL' })).toBe(true);
    expect(esCancelacionProcedente({ derecho: 'CANCELACION', decision: 'IMPROCEDENTE' })).toBe(false);
    expect(esCancelacionProcedente({ derecho: 'CANCELACION', decision: null })).toBe(false);
    expect(esCancelacionProcedente({ derecho: 'RECTIFICACION', decision: 'PROCEDE' })).toBe(false);
  });

  it('los conteos se leen como texto; sin conteos, una raya', () => {
    expect(textoConteosCancelacion({ contactos: 2, consentimientos_revocados: 3 })).toBe('Contactos: 2 · Consentimientos revocados: 3');
    expect(textoConteosCancelacion(null)).toBe('—');
    expect(textoConteosCancelacion({})).toBe('—');
  });
});
