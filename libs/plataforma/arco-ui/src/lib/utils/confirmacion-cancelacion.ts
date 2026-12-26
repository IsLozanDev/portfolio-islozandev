import type { OpcionesConfirmacionDestructiva } from '@vitrina/shared/ui';
import { MENSAJES_CANCELACION_ARCO, textoConfirmarCancelacion, textoConfirmarReintentoCancelacion } from '../models/mensajes-arco';
import type { ModoCancelacion } from './acciones-arco';

/** El reintento avisa que solo corren los sistemas con error: el endpoint no repite los terminados (spec 68). */
export function confirmacionCancelacion(numero: string, modo: ModoCancelacion): OpcionesConfirmacionDestructiva {
  if (modo === 'reintentar') {
    return {
      titulo: textoConfirmarReintentoCancelacion(numero),
      texto: `${MENSAJES_CANCELACION_ARCO.textoReintento} ${MENSAJES_CANCELACION_ARCO.textoConfirmar}`,
      textoConfirmar: MENSAJES_CANCELACION_ARCO.reintentar,
    };
  }
  return { titulo: textoConfirmarCancelacion(numero), texto: MENSAJES_CANCELACION_ARCO.textoConfirmar, textoConfirmar: MENSAJES_CANCELACION_ARCO.ejecutar };
}
