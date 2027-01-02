import { randomUUID, type JsonWebKey } from 'node:crypto';
import { TOKEN_CANAL_EDGE } from '@vitrina/shared/contracts';
import { importJWK, SignJWT } from 'jose';

const MILISEGUNDOS_POR_SEGUNDO = 1000;

/** Un token por intento: el `jti` sirve una vez. `ahoraMs` es la hora de la nube. */
export async function firmarToken(agenteId: string, llavePrivada: JsonWebKey, ahoraMs: number): Promise<string> {
  const emitidoEn = Math.floor(ahoraMs / MILISEGUNDOS_POR_SEGUNDO);
  return new SignJWT({})
    .setProtectedHeader({ alg: TOKEN_CANAL_EDGE.algoritmo })
    .setSubject(agenteId)
    .setAudience(TOKEN_CANAL_EDGE.audiencia)
    .setJti(randomUUID())
    .setIssuedAt(emitidoEn)
    .setExpirationTime(emitidoEn + TOKEN_CANAL_EDGE.vigenciaSegundos)
    .sign(await importJWK({ ...llavePrivada }, TOKEN_CANAL_EDGE.algoritmo));
}
