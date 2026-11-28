import { AlertaPlazoNoCorrespondeError, ReintentoResueltoError } from '../errores.js';
import { proximoIntento, type ResultadoReintentable } from './calendario-reintentos.js';
import { inicioAlerta } from './plazo-envio.js';

/** Los mismos que el CHECK de fe.reintento_envio.estado. */
export const ESTADOS_REINTENTO = ['PENDIENTE', 'RESUELTO'] as const;
export type EstadoReintento = (typeof ESTADOS_REINTENTO)[number];

export const VERSION_INICIAL_REINTENTO = 1;
const INTENTOS_AL_ENTRAR = 1;

export interface ReintentoEnvioProps {
  comprobanteId: string;
  tenantId: string;
  estado: EstadoReintento;
  /** Fallos registrados en el calendario, no los intentos de fe.envio. */
  intentos: number;
  ultimoResultado: ResultadoReintentable;
  proximoIntentoEn: Date;
  venceEnvioEn: Date;
  vencido: boolean;
  alertadoEn: Date | null;
  version: number;
  creadoEn: Date;
  modificadoEn: Date | null;
}

export interface EntradaCalendario {
  comprobanteId: string;
  tenantId: string;
  resultado: ResultadoReintentable;
  venceEnvioEn: Date;
}

/**
 * El calendario de reintentos de un comprobante en PENDIENTE_ENVIO (spec 56). Pasado el plazo se sigue reintentando
 * cada hora con la marca `vencido`: SUNAT decide si lo acepta (TR-RNF-104).
 */
export class ReintentoEnvio {
  private constructor(private readonly props: ReintentoEnvioProps) {}

  static reconstituir(props: ReintentoEnvioProps): ReintentoEnvio {
    return new ReintentoEnvio({ ...props });
  }

  static iniciar({ comprobanteId, tenantId, resultado, venceEnvioEn }: EntradaCalendario, ahora: Date): ReintentoEnvio {
    return new ReintentoEnvio({
      comprobanteId,
      tenantId,
      estado: 'PENDIENTE',
      intentos: INTENTOS_AL_ENTRAR,
      ultimoResultado: resultado,
      proximoIntentoEn: proximoIntento(resultado, INTENTOS_AL_ENTRAR, ahora),
      venceEnvioEn,
      vencido: venceEnvioEn <= ahora,
      alertadoEn: null,
      version: VERSION_INICIAL_REINTENTO,
      creadoEn: ahora,
      modificadoEn: null,
    });
  }

  get datos(): Readonly<ReintentoEnvioProps> {
    return this.props;
  }

  /** Devuelve `true` si con este fallo la fila pasó a vencida: el aviso crítico sale una sola vez. */
  registrarFallo(resultado: ResultadoReintentable, ahora: Date): boolean {
    this.exigirPendiente();
    const estabaVencido = this.props.vencido;
    this.props.intentos += 1;
    this.props.ultimoResultado = resultado;
    this.props.proximoIntentoEn = proximoIntento(resultado, this.props.intentos, ahora);
    this.props.vencido = this.props.venceEnvioEn <= ahora;
    this.cambiado(ahora);
    return this.props.vencido && !estabaVencido;
  }

  resolver(ahora: Date): void {
    this.exigirPendiente();
    this.props.estado = 'RESUELTO';
    this.cambiado(ahora);
  }

  debeAlertar(ahora: Date): boolean {
    return this.props.estado === 'PENDIENTE' && this.props.alertadoEn === null && inicioAlerta(this.props.venceEnvioEn) <= ahora;
  }

  marcarAlertado(ahora: Date): void {
    if (!this.debeAlertar(ahora)) throw new AlertaPlazoNoCorrespondeError();
    this.props.alertadoEn = ahora;
    this.cambiado(ahora);
  }

  private exigirPendiente(): void {
    if (this.props.estado === 'RESUELTO') throw new ReintentoResueltoError();
  }

  private cambiado(ahora: Date): void {
    this.props.version += 1;
    this.props.modificadoEn = ahora;
  }
}
