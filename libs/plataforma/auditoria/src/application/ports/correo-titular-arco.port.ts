export const CORREO_TITULAR_ARCO = Symbol('CorreoTitularArco');

export interface CorreoTitularComando {
  plantilla: string;
  correo: string;
  variables: Record<string, string>;
  /** UUID: la misma clave en el tenant no manda un segundo correo. */
  claveIdempotencia: string;
}

/** Sobre NOTIFICACION_PORT, con finalidad TRANSACCIONAL: aud no importa not (PL-10). Lo arma apps/worker. */
export interface CorreoTitularArco {
  enviar(comando: CorreoTitularComando): Promise<void>;
}
