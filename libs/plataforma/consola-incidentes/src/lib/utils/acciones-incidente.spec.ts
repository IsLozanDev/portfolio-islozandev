import { ESTADOS_INCIDENTE } from '../models/estados-incidente';
import { accionesDe } from './acciones-incidente';

describe('accionesDe', () => {
  it('cada estado ofrece solo lo que admite la API del spec 63', () => {
    const activas = Object.fromEntries(
      ESTADOS_INCIDENTE.map((estado) => [
        estado,
        Object.entries(accionesDe(estado))
          .filter(([, disponible]) => disponible)
          .map(([accion]) => accion),
      ]),
    );

    expect(activas).toEqual({
      BORRADOR: ['confirmar', 'descartar', 'descargarInforme'],
      ABIERTO: ['actualizarMedidas', 'notificarAnpd', 'descargarInforme'],
      NOTIFICADO: ['actualizarMedidas', 'cerrar', 'descargarInforme'],
      NOTIFICADO_FUERA_DE_PLAZO: ['actualizarMedidas', 'cerrar', 'descargarInforme'],
      DESCARTADO: [],
      CERRADO: ['descargarInforme'],
    });
  });
});
