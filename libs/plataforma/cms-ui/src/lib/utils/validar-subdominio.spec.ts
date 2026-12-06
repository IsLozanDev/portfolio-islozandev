import { FormControl } from '@angular/forms';
import { ERROR_SUBDOMINIO, esSubdominioValido, validarSubdominio } from './validar-subdominio';

describe('validar subdominio (las mismas reglas y casos que Subdominio del back)', () => {
  it.each(['donlucho', 'don-lucho', 'abc', 'pollos24', 'a'.repeat(40)])('acepta %s', (texto) => {
    expect(esSubdominioValido(texto)).toBe(true);
  });

  it.each([
    ['con mayúsculas', 'DonLucho'],
    ['de 2 caracteres', 'ab'],
    ['de 41 caracteres', 'a'.repeat(41)],
    ['con guion al inicio', '-donlucho'],
    ['con guion al final', 'donlucho-'],
    ['con punto', 'don.lucho'],
    ['con espacio', 'don lucho'],
    ['con tilde', 'sazón'],
  ])('rechaza un subdominio %s', (_caso, texto) => {
    expect(esSubdominioValido(texto)).toBe(false);
  });

  it('como validador: error de formato; vacío se lo deja a required', () => {
    expect(validarSubdominio(new FormControl('DonLucho', { nonNullable: true }))).toEqual({ [ERROR_SUBDOMINIO]: true });
    expect(validarSubdominio(new FormControl('donlucho', { nonNullable: true }))).toBeNull();
    expect(validarSubdominio(new FormControl('', { nonNullable: true }))).toBeNull();
  });
});
