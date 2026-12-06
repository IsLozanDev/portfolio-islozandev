import { DominioInvalidoError, SubdominioInvalidoError, SubdominioNoDisponibleError } from '../src/domain/errores.js';
import { Host } from '../src/domain/host.js';
import { SUBDOMINIOS_RESERVADOS, Subdominio } from '../src/domain/subdominio.js';

const DOMINIOS_BASE = ['sazonpos.pe', 'psicoagenda.pe'];

describe('Subdominio', () => {
  it.each(['donlucho', 'don-lucho', 'abc', 'pollos24', 'a'.repeat(40)])('acepta %s', (texto) => {
    expect(Subdominio.crear(texto).valor).toBe(texto);
  });

  it('arma su host bajo el dominio base del producto', () => {
    expect(Subdominio.crear('donlucho').hostBajo('sazonpos.pe')).toBe('donlucho.sazonpos.pe');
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
  ])('rechaza un subdominio %s con SUBDOMINIO_INVALIDO', (_caso, texto) => {
    expect(() => Subdominio.crear(texto)).toThrow(SubdominioInvalidoError);
  });

  it.each(SUBDOMINIOS_RESERVADOS)('rechaza el reservado %s con SUBDOMINIO_NO_DISPONIBLE', (reservado) => {
    expect(() => Subdominio.crear(reservado)).toThrow(SubdominioNoDisponibleError);
  });
});

describe('Host', () => {
  it('normaliza a minúsculas y sin espacios', () => {
    expect(Host.crear('  WWW.PolleriaDonLucho.pe ').valor).toBe('www.polleriadonlucho.pe');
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
  ])('rechaza un host %s con DOMINIO_INVALIDO', (_caso, texto) => {
    expect(() => Host.crear(texto)).toThrow(DominioInvalidoError);
  });

  it('acepta una etiqueta de 63 caracteres', () => {
    expect(Host.crear(`${'a'.repeat(63)}.pe`).valor).toHaveLength(66);
  });

  it.each(['sazonpos.pe', 'donlucho.sazonpos.pe', 'www.donlucho.SAZONPOS.pe', 'consultorio.psicoagenda.pe'])(
    'un host bajo un dominio base de la plataforma (%s) da DOMINIO_INVALIDO',
    (texto) => {
      expect(() => Host.crear(texto).exigirFueraDe(DOMINIOS_BASE)).toThrow(DominioInvalidoError);
    },
  );

  it.each(['www.polleriadonlucho.pe', 'sazonpos.pe.com', 'misazonpos.pe'])('%s no cae bajo ningún dominio base', (texto) => {
    expect(() => Host.crear(texto).exigirFueraDe(DOMINIOS_BASE)).not.toThrow();
  });
});
