import { createHash, createPublicKey } from 'node:crypto';
import type { LlavePublicaEdge } from '@vitrina/shared/contracts';
import { LlaveInvalidaError } from './errores.js';

const TIPO = 'EC';
const CURVA = 'P-256';
const PARTE_PRIVADA = 'd';

/** Llave pública EC P-256 de un equipo, con su huella (RFC 7638) para reconocerla. */
export class LlavePublica {
  private constructor(
    readonly jwk: LlavePublicaEdge,
    readonly huella: string,
  ) {}

  static crear(entrada: Readonly<Record<string, unknown>>): LlavePublica {
    const { kty, crv, x, y } = entrada;
    if (PARTE_PRIVADA in entrada || kty !== TIPO || crv !== CURVA || typeof x !== 'string' || typeof y !== 'string') throw new LlaveInvalidaError();
    const jwk = enFormaCanonica({ kty, crv, x, y });
    return new LlavePublica(jwk, huellaDe(jwk));
  }
}

/** Importar la llave comprueba que el punto esté en la curva; exportarla deja una sola forma de escribirla. */
function enFormaCanonica(jwk: LlavePublicaEdge): LlavePublicaEdge {
  try {
    const { x, y } = createPublicKey({ key: { ...jwk }, format: 'jwk' }).export({ format: 'jwk' });
    return { kty: TIPO, crv: CURVA, x: String(x), y: String(y) };
  } catch {
    throw new LlaveInvalidaError();
  }
}

/** RFC 7638: SHA-256 de los campos obligatorios en orden alfabético y sin espacios. */
function huellaDe({ crv, kty, x, y }: LlavePublicaEdge): string {
  return createHash('sha256').update(JSON.stringify({ crv, kty, x, y })).digest('base64url');
}
