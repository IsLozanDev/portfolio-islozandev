import { ProtectorDpapi } from '../src/windows/protector-dpapi.js';

// El CI corre en Linux: DPAPI solo existe en Windows.
const describeEnWindows = process.platform === 'win32' ? describe : describe.skip;

describeEnWindows('DPAPI', () => {
  it('cifra y descifra un texto con acentos, y el cifrado no lo contiene', async () => {
    const protector = new ProtectorDpapi();
    const cifrado = await protector.cifrar('{"d":"señal"}');
    expect(Buffer.from(cifrado, 'base64').toString('latin1')).not.toContain('"d"');
    expect(await protector.descifrar(cifrado)).toBe('{"d":"señal"}');
  });

  it('un cifrado alterado falla', async () => {
    await expect(new ProtectorDpapi().descifrar(Buffer.from('alterado').toString('base64'))).rejects.toThrow();
  });
});
