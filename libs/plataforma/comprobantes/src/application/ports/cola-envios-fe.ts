/** Del barrido del calendario (spec 56): un solo intento, la siguiente espera la fija el calendario. */
export const ORIGEN_CALENDARIO = 'CALENDARIO';

/** Un trabajo de la cola `fe-envios`: el worker lee el comprobante con el contexto de su tenant. */
export interface TrabajoEnvioFe {
  tenantId: string;
  comprobanteId: string;
  /** Ausente en el envío que sigue a la emisión. */
  origen?: typeof ORIGEN_CALENDARIO;
}

/** Un reintento del calendario; `intentos` son los fallos ya registrados y van en el jobId. */
export interface TrabajoCalendarioFe {
  tenantId: string;
  comprobanteId: string;
  intentos: number;
}

export interface ColaEnviosFe {
  /** jobId = comprobanteId: un `cpe.emitido` reentregado no encola otro envío. */
  encolar(trabajo: TrabajoEnvioFe): Promise<void>;
  /** jobId = `${comprobanteId}-r${intentos}`, con un solo intento: dos barridos seguidos no duplican el trabajo. */
  encolarDelCalendario(trabajo: TrabajoCalendarioFe): Promise<void>;
  /**
   * Spec 57: reenvío manual del monitor, como un intento del calendario. `intentos` son las filas de fe.envio y van en
   * el jobId `${comprobanteId}-m${intentos}`: dos clics sin un intento nuevo en medio no duplican el trabajo.
   */
  encolarReenvio(trabajo: TrabajoCalendarioFe): Promise<void>;
}

/** Del trabajo en curso, para saber si un ERROR_TECNICO agota los reintentos de BullMQ. */
export interface IntentoTrabajoEnvio {
  numero: number;
  esUltimo: boolean;
}
