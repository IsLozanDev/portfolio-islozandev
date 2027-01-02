import { generateKeyPairSync, type JsonWebKey } from 'node:crypto';
import type { LlavePublicaEdge } from '@vitrina/shared/contracts';

const CURVA = 'P-256';

export interface ParDeLlaves {
  publica: LlavePublicaEdge;
  privada: JsonWebKey;
}

export function crearParDeLlaves(): ParDeLlaves {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: CURVA });
  const { x, y } = publicKey.export({ format: 'jwk' });
  return { publica: { kty: 'EC', crv: CURVA, x: String(x), y: String(y) }, privada: privateKey.export({ format: 'jwk' }) };
}
