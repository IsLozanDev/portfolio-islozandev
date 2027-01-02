import { PROTOCOLO_CANAL_EDGE, type ErrorCanalEdge, type RechazoCanal } from '@vitrina/shared/contracts';
import type { DependenciasEdge } from './dependencias-edge.js';
import type { AgenteParaConexion } from './ports/lectura-sin-tenant.js';
import type { DatosConexion } from './ports/repositorio-agentes.js';

export interface ConexionAutenticada {
  agenteId: string;
  tenantId: string;
  sucursalId: string;
  datos: DatosConexion;
}

export interface SolicitudConexion extends DatosConexion {
  token: string;
  protocolo: number;
}

export type MotivoCorte = Extract<ErrorCanalEdge, 'AGENTE_REVOCADO' | 'AGENTE_SUSPENDIDO'>;

/** Motivo por el que el canal no acepta la conexión; viaja en el `connect_error`. */
export class ConexionRechazadaError extends Error {
  constructor(readonly rechazo: RechazoCanal) {
    super(rechazo.codigo);
  }
}

const EVENTO_AUTENTICACION_ERROR = 'edge.autenticacion.error';

/** Decide si un agente puede abrir el canal, con el token que firma su llave. */
export class AutenticarConexion {
  constructor(private readonly dependencias: DependenciasEdge) {}

  async ejecutar(solicitud: SolicitudConexion): Promise<ConexionAutenticada> {
    if (solicitud.protocolo !== PROTOCOLO_CANAL_EDGE) throw rechazar('PROTOCOLO_NO_SOPORTADO');
    try {
      return await this.autenticar(solicitud);
    } catch (error) {
      if (error instanceof ConexionRechazadaError) throw error;
      this.dependencias.registro.aviso(EVENTO_AUTENTICACION_ERROR, {}, error);
      throw rechazar('NO_DISPONIBLE');
    }
  }

  private async autenticar({ token, versionAgente, sistemaOperativo }: SolicitudConexion): Promise<ConexionAutenticada> {
    const { verificadorToken, lecturaSinTenant, tokensUsados } = this.dependencias;
    const agenteId = verificadorToken.agenteDeclarado(token);
    const agente = agenteId ? await lecturaSinTenant.agenteParaConexion(agenteId) : null;
    if (!agenteId || !agente) throw this.tokenInvalido();
    const jti = await verificadorToken.verificar(token, agente.llavePublica);
    if (!jti || !(await tokensUsados.usar(jti))) throw this.tokenInvalido();

    // Después de la firma: el motivo solo lo conoce el dueño de la llave.
    const motivo = motivoDeCorte(agente);
    if (motivo) throw rechazar(motivo);
    return { agenteId, tenantId: agente.tenantId, sucursalId: agente.sucursalId, datos: { versionAgente, sistemaOperativo } };
  }

  /** Con la hora de la nube, para que un equipo con el reloj desajustado se corrija y reintente. */
  private tokenInvalido(): ConexionRechazadaError {
    return new ConexionRechazadaError({ codigo: 'TOKEN_INVALIDO', hora_servidor: this.dependencias.reloj.now().toISOString() });
  }
}

/** Por qué un agente conocido no puede estar conectado, o `null` si puede. */
export function motivoDeCorte({ revocado, opera }: Pick<AgenteParaConexion, 'revocado' | 'opera'>): MotivoCorte | null {
  if (revocado) return 'AGENTE_REVOCADO';
  return opera ? null : 'AGENTE_SUSPENDIDO';
}

function rechazar(codigo: Exclude<ErrorCanalEdge, 'TOKEN_INVALIDO'>): ConexionRechazadaError {
  return new ConexionRechazadaError({ codigo });
}
