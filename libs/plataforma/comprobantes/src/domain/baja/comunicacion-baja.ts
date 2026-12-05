import { EnvioAsincrono, PREFIJOS_ENVIO_ASINCRONO, propsIniciales, type DatosNuevoEnvioAsincrono, type EnvioAsincronoProps } from '../envio-asincrono.js';

/**
 * TR-RF-058: la comunicación de baja (RA) de una factura o una nota de factura, una por solicitud. Mismo ciclo que el
 * resumen; el rechazo lo avisa la solicitud (`fe.baja.rechazada`).
 */
export class ComunicacionBaja extends EnvioAsincrono {
  private constructor(props: EnvioAsincronoProps) {
    super(props);
  }

  static reconstituir(props: EnvioAsincronoProps): ComunicacionBaja {
    return new ComunicacionBaja({ ...props });
  }

  static crear(datos: DatosNuevoEnvioAsincrono, ahora: Date): ComunicacionBaja {
    return new ComunicacionBaja(propsIniciales(PREFIJOS_ENVIO_ASINCRONO.baja, datos, ahora));
  }
}
