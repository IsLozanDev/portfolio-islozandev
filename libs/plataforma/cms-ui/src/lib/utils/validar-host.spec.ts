import { FormControl } from '@angular/forms';
import { ERROR_HOST, esHostValido, normalizarHost, validarHost } from './validar-host';

describe('validar host (las mismas reglas y casos que Host del back)', () => {
  it('normaliza a minúsculas y sin espacios', () => {
    expect(normalizarHost('  WWW.PolleriaDonLucho.pe ')).toBe('www.polleriadonlucho.pe');
    expect(esHostValido('  WWW.PolleriaDonLucho.pe ')).toBe(true);
  });

  it.each([
    ['sin punto', 'localhost'],
    ['con puerto', 'www.polleria.pe:8080'],
    ['con ruta', 'www.polleria.pe/menu'],
    ['con esquema', 'https://www.polleria.pe'],
    ['con punto final', 'www.polleria.pe.'],
    ['con etiqueta vacía', 'www..polleria.pe'],
    ['con guion al borde de una etiqueta', 'www.-polleria.pe'],
    ['con una etiqueta de 64 caracteres', `${'a'.repeat(64)}.pe`],
    ['de más de 253 caracteres', `${Array.from({ length: 64 }, () => 'abc').join('.')}.pe`],
    ['vacío', '   '],
  ])('rechaza un host %s', (_caso, texto) => {
    expect(esHostValido(texto)).toBe(false);
  });

  it('acepta una etiqueta de 63 caracteres', () => {
    expect(esHostValido(`${'a'.repeat(63)}.pe`)).toBe(true);
  });

  it('como validador: error de FQDN; vacío se lo deja a required', () => {
    expect(validarHost(new FormControl('https://www.polleria.pe', { nonNullable: true }))).toEqual({ [ERROR_HOST]: true });
    expect(validarHost(new FormControl('www.polleriadonlucho.pe', { nonNullable: true }))).toBeNull();
    expect(validarHost(new FormControl('', { nonNullable: true }))).toBeNull();
  });
});
