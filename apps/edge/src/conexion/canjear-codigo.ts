import { ERRORES_CANJE_EDGE, RUTA_ENROLAMIENTOS_EDGE, type RespuestaEnrolamiento, type SolicitudEnrolamiento } from '@vitrina/shared/contracts';
import { ErrorAgente } from '../errores.js';

const LIMITE_MS = 20_000;
const DEMASIADAS_SOLICITUDES = 429;

/** La nube ya conoce esa llave con otro agente. */
export class LlaveYaUsadaError extends ErrorAgente {
  constructor() {
    super('La nube no aceptó la llave de este equipo');
  }
}

export async function canjearCodigo(url: string, solicitud: SolicitudEnrolamiento): Promise<RespuestaEnrolamiento> {
  const respuesta = await enviar(new URL(RUTA_ENROLAMIENTOS_EDGE, url), solicitud);
  const cuerpo = (await respuesta.json().catch(() => null)) as (RespuestaEnrolamiento & { codigo?: string; mensaje?: string }) | null;
  if (respuesta.ok && cuerpo?.agente_id) return cuerpo;
  if (cuerpo?.codigo === ERRORES_CANJE_EDGE.llaveInvalida) throw new LlaveYaUsadaError();
  if (respuesta.status === DEMASIADAS_SOLICITUDES) throw new ErrorAgente('Demasiados intentos seguidos. Espera un minuto y vuelve a probar.');
  throw new ErrorAgente(cuerpo?.mensaje ?? `La API respondió ${respuesta.status} y no se pudo enrolar el equipo`);
}

async function enviar(url: URL, solicitud: SolicitudEnrolamiento): Promise<Response> {
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(solicitud),
      redirect: 'error',
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  } catch {
    throw new ErrorAgente('No se pudo llegar a la API. Revisa internet y la URL, y repite el mismo comando: el código sigue sirviendo.');
  }
}
