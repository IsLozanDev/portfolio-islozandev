import { TOKEN_CANAL_EDGE, type LlavePublicaEdge } from '@vitrina/shared/contracts';
import { decodeJwt, importJWK, jwtVerify } from 'jose';
import type { VerificadorTokenAgente } from '../../application/ports/verificador-token-agente.js';

/** Desfase de reloj que se perdona. Con la vigencia de 60 s, un token deja de valer a los 2 minutos: lo que dura su `jti`. */
const TOLERANCIA_RELOJ_SEGUNDOS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class VerificadorTokenJose implements VerificadorTokenAgente {
  agenteDeclarado(token: string): string | null {
    try {
      const { sub } = decodeJwt(token);
      return sub && UUID.test(sub) ? sub : null;
    } catch {
      return null;
    }
  }

  async verificar(token: string, llave: LlavePublicaEdge): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, await importJWK({ ...llave }, TOKEN_CANAL_EDGE.algoritmo), {
        algorithms: [TOKEN_CANAL_EDGE.algoritmo],
        audience: TOKEN_CANAL_EDGE.audiencia,
        // Desde `iat`: un equipo no puede firmarse un token de larga vida.
        maxTokenAge: TOKEN_CANAL_EDGE.vigenciaSegundos,
        clockTolerance: TOLERANCIA_RELOJ_SEGUNDOS,
        requiredClaims: ['sub', 'jti', 'exp'],
      });
      return payload.jti && UUID.test(payload.jti) ? payload.jti : null;
    } catch {
      return null;
    }
  }
}
