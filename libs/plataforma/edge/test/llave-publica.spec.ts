import { generateKeyPairSync } from 'node:crypto';
import { calculateJwkThumbprint } from 'jose';
import { LlaveInvalidaError } from '../src/domain/errores.js';
import { LlavePublica } from '../src/domain/llave-publica.js';

const nuevaLlave = (namedCurve: string) => generateKeyPairSync('ec', { namedCurve });
const jwkPublico = (namedCurve = 'P-256') => nuevaLlave(namedCurve).publicKey.export({ format: 'jwk' }) as Record<string, unknown>;

describe('Llave pública del equipo', () => {
  it('acepta una P-256 y calcula su huella RFC 7638', async () => {
    const jwk = jwkPublico();
    const llave = LlavePublica.crear(jwk);
    expect(llave.huella).toBe(await calculateJwkThumbprint(jwk));
    expect(llave.huella).toHaveLength(43);
    expect(llave.jwk).toEqual({ kty: 'EC', crv: 'P-256', x: jwk['x'], y: jwk['y'] });
  });

  it('descarta los campos que no son de la llave y conserva la huella', () => {
    const jwk = jwkPublico();
    const llave = LlavePublica.crear({ ...jwk, kid: 'otra', use: 'sig' });
    expect(llave.huella).toBe(LlavePublica.crear(jwk).huella);
    expect(llave.jwk).not.toHaveProperty('kid');
  });

  it.each([
    ['otra curva', () => jwkPublico('P-384')],
    ['la parte privada', () => nuevaLlave('P-256').privateKey.export({ format: 'jwk' }) as Record<string, unknown>],
    ['un punto fuera de la curva', () => ({ ...jwkPublico(), y: Buffer.alloc(32, 7).toString('base64url') })],
    ['coordenadas que no son texto', () => ({ ...jwkPublico(), x: 5 })],
    ['otro tipo de llave', () => ({ kty: 'RSA', n: 'a', e: 'AQAB' })],
    ['nada', () => ({})],
  ])('rechaza %s', (_caso, crear) => {
    expect(() => LlavePublica.crear(crear())).toThrow(LlaveInvalidaError);
  });
});
