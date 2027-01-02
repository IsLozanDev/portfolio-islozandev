import type { LlavePublicaEdge } from '@vitrina/shared/contracts';

export interface VerificadorTokenAgente {
  /** El `sub` sin verificar: solo sirve para buscar la llave. `null` si no es un token o el `sub` no es un uuid. */
  agenteDeclarado(token: string): string | null;
  /** Comprueba firma, destinatario y vigencia, y devuelve el `jti`. `null` si algo no cumple. */
  verificar(token: string, llave: LlavePublicaEdge): Promise<string | null>;
}
