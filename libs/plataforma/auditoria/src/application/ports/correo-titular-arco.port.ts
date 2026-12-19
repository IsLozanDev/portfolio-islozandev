export const CORREO_TITULAR_ARCO = Symbol('CorreoTitularArco');

/** Un archivo de ARC del tenant del contexto que viaja con el correo (spec 65: el compilado de un ACCESO). */
export interface AdjuntoCorreoTitular {
  archivoId: string;
  /** Con extensión; es el nombre que ve el titular. */
  nombre: string;
  mime: string;
}

export interface CorreoTitularComando {
  plantilla: string;
  correo: string;
  variables: Record<string, string>;
  /** UUID: la misma clave en el tenant no manda un segundo correo. */
  claveIdempotencia: string;
  adjuntos?: readonly AdjuntoCorreoTitular[];
}

/**
 * Sobre NOTIFICACION_PORT, con finalidad TRANSACCIONAL: aud no importa not (PL-10). Se une a la transacción del
 * llamador. Lo arman apps/worker (constancia) y apps/api (respuesta, improcedencia y prórroga).
 */
export interface CorreoTitularArco {
  enviar(comando: CorreoTitularComando): Promise<void>;
}
