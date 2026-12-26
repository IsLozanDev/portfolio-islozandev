import { aSolicitudArcoDetalle, type SolicitudArcoDetalleDto } from '../models/solicitud-arco';
import { aporteDePrueba, detalleDePrueba, ID_COMPILADO } from '../../testing/solicitudes-de-prueba';
import { accionesDe, decisionesPermitidas } from './acciones-arco';

const visibles = (cambios: Partial<SolicitudArcoDetalleDto>) =>
  Object.entries(accionesDe(aSolicitudArcoDetalle(detalleDePrueba(cambios))))
    .filter(([, visible]) => visible)
    .map(([accion]) => accion);

const DECIDIDA = { decision: 'PROCEDE', fundamento: 'Se verificó la identidad del titular.' } as const;
const EJECUTADA = '2026-10-20T15:00:00Z';

describe('acciones de una solicitud ARCO (spec 67)', () => {
  it('REGISTRADA: iniciar la atención y prorrogar', () => {
    expect(visibles({})).toEqual(['iniciarAtencion', 'prorrogar']);
  });

  it('EN_ATENCION sin decisión: decidir y prorrogar; con un aporte en ERROR, también reintentar', () => {
    expect(visibles({ estado: 'EN_ATENCION' })).toEqual(['decidir', 'prorrogar']);
    expect(visibles({ estado: 'EN_ATENCION', aportes: [aporteDePrueba({ estado: 'ERROR', datos: null })] })).toEqual([
      'reintentarAportes',
      'decidir',
      'prorrogar',
    ]);
  });

  it('un ACCESO decidido en EN_ATENCION se responde; ya prorrogado no se prorroga otra vez', () => {
    expect(visibles({ estado: 'EN_ATENCION', ...DECIDIDA, prorrogada: true })).toEqual(['responder']);
  });

  it('RECTIFICACION y OPOSICION en EN_EJECUCION: marcar ejecutada; ejecutada, responder', () => {
    for (const derecho of ['RECTIFICACION', 'OPOSICION'] as const) {
      expect(visibles({ derecho, estado: 'EN_EJECUCION', ...DECIDIDA })).toEqual(['prorrogar', 'marcarEjecutada']);
      expect(visibles({ derecho, estado: 'EN_EJECUCION', ...DECIDIDA, ejecutada_en: EJECUTADA })).toEqual(['prorrogar', 'responder']);
    }
  });

  it('una CANCELACION en EN_EJECUCION no ofrece «Marcar ejecutada»: es del spec 68', () => {
    expect(visibles({ derecho: 'CANCELACION', estado: 'EN_EJECUCION', ...DECIDIDA })).toEqual(['prorrogar']);
  });

  it('vencida no se prorroga; respondida con compilado solo lo descarga', () => {
    expect(visibles({ estado: 'EN_ATENCION', vencida: true, dias_habiles_restantes: 0 })).toEqual(['decidir']);
    expect(visibles({ estado: 'RESPONDIDA', ...DECIDIDA, compilado_archivo_id: ID_COMPILADO, dias_habiles_restantes: null })).toEqual([
      'descargarCompilado',
    ]);
    expect(visibles({ estado: 'IMPROCEDENTE', decision: 'IMPROCEDENTE', dias_habiles_restantes: null })).toEqual([]);
  });

  it('con un aporte en ERROR no se ofrece PROCEDE', () => {
    const conError = aSolicitudArcoDetalle(detalleDePrueba({ aportes: [aporteDePrueba(), aporteDePrueba({ aportante: 'AUD', estado: 'ERROR', datos: null })] }));
    expect(decisionesPermitidas(conError.aportes)).toEqual(['PROCEDE_PARCIAL', 'IMPROCEDENTE']);
    expect(decisionesPermitidas([])).toEqual(['PROCEDE', 'PROCEDE_PARCIAL', 'IMPROCEDENTE']);
  });
});
