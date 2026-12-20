import { convertirMarkdown, esEnlacePermitido } from './markdown';

describe('convertirMarkdown', () => {
  it('convierte negrita, cursiva, listas y párrafos', () => {
    const html = convertirMarkdown('Hola **mundo** y *todos*\n\n- uno\n- dos');
    expect(html).toContain('<strong>mundo</strong>');
    expect(html).toContain('<em>todos</em>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<li>uno</li>');
  });

  it('convierte títulos ## y ###', () => {
    expect(convertirMarkdown('## Horarios')).toContain('<h2>Horarios</h2>');
    expect(convertirMarkdown('### Sábados')).toContain('<h3>Sábados</h3>');
  });

  it('un # no se convierte en h1', () => {
    const html = convertirMarkdown('# Principal');
    expect(html).not.toContain('<h1');
    expect(html).toContain('<p>Principal</p>');
  });

  it('una tabla no se convierte', () => {
    const html = convertirMarkdown('| a | b |\n| - | - |\n| 1 | 2 |');
    expect(html).not.toContain('<table');
    expect(html).toContain('| a | b |');
  });

  it('el HTML del texto no sale como etiqueta', () => {
    const html = convertirMarkdown('Antes <script>alert(1)</script> después\n\n<div onclick="x()">caja</div>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<div');
    expect(html).toContain('&lt;script&gt;');
  });

  it('un enlace javascript: no sale como href', () => {
    const html = convertirMarkdown('[clic](javascript:alert(1))');
    expect(html).not.toContain('href');
    expect(html).toContain('clic');
  });

  it('un enlace permitido sale con su href', () => {
    expect(convertirMarkdown('[Citas](/citas)')).toContain('<a href="/citas">Citas</a>');
    expect(convertirMarkdown('[Web](https://ejemplo.pe)')).toContain('<a href="https://ejemplo.pe">Web</a>');
  });

  it('una imagen sale como su texto alternativo', () => {
    const html = convertirMarkdown('![Fachada](https://ejemplo.pe/a.png)');
    expect(html).not.toContain('<img');
    expect(html).toContain('Fachada');
  });
});

describe('esEnlacePermitido', () => {
  it.each(['/especialistas', 'https://ejemplo.pe', 'mailto:hola@ejemplo.pe', 'tel:+51 999 888 777'])('acepta %s', (enlace) => {
    expect(esEnlacePermitido(enlace)).toBe(true);
  });

  it.each(['//otro.host', 'http://ejemplo.pe', 'javascript:alert(1)', 'data:text/html,x', 'citas'])('rechaza %s', (enlace) => {
    expect(esEnlacePermitido(enlace)).toBe(false);
  });
});
