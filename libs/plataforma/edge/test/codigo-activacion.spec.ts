import { ALFABETO_CODIGO, crearCodigoActivacion, esCanjeable, generarTextoCodigo, hashDeCodigo, type CodigoActivacion } from '../src/domain/codigo-activacion.js';

const AHORA = new Date('2027-01-02T15:00:00.000Z');
const enMinutos = (minutos: number) => new Date(AHORA.getTime() + minutos * 60_000);

const codigo = (cambios: Partial<CodigoActivacion> = {}): CodigoActivacion => ({
  ...crearCodigoActivacion({ id: 'codigo', tenantId: 'tenant', sucursalId: 'sucursal', texto: 'K7M2Q9XP', actor: 'ana', ahora: AHORA }),
  ...cambios,
});

describe('Código de activación', () => {
  it('tiene 8 caracteres del alfabeto sin 0, 1, I, L ni O, y no se repite', () => {
    const textos = Array.from({ length: 500 }, generarTextoCodigo);
    for (const texto of textos) expect(texto).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
    expect(new Set(textos).size).toBe(textos.length);
    expect(ALFABETO_CODIGO).toHaveLength(31);
  });

  it('k7m2-q9xp y «K7M2 Q9XP» son el mismo código que K7M2Q9XP', () => {
    expect(hashDeCodigo('k7m2-q9xp')).toBe(hashDeCodigo('K7M2Q9XP'));
    expect(hashDeCodigo(' K7M2 Q9XP ')).toBe(hashDeCodigo('K7M2Q9XP'));
    expect(hashDeCodigo('K7M2Q9XR')).not.toBe(hashDeCodigo('K7M2Q9XP'));
  });

  it('guarda el hash y no el texto', () => {
    expect(codigo().codigoHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(codigo())).not.toContain('K7M2Q9XP');
  });

  it('sirve a los 29 minutos y no a los 30 ni a los 31', () => {
    expect(esCanjeable(codigo(), enMinutos(29))).toBe(true);
    expect(esCanjeable(codigo(), enMinutos(30))).toBe(false);
    expect(esCanjeable(codigo(), enMinutos(31))).toBe(false);
  });

  it('no sirve usado ni anulado', () => {
    expect(esCanjeable(codigo({ usadoEn: AHORA, agenteId: 'agente' }), AHORA)).toBe(false);
    expect(esCanjeable(codigo({ anuladoEn: AHORA }), AHORA)).toBe(false);
  });
});
