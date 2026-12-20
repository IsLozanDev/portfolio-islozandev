import { enlaceCorreo, enlaceTelefono, enlaceWhatsapp } from './enlaces-contacto';

describe('enlaces de contacto (84d)', () => {
  it('teléfono con tel: solo con dígitos y +', () => {
    expect(enlaceTelefono('(01) 555-0134')).toBe('tel:015550134');
    expect(enlaceTelefono('+51 1 555 0134')).toBe('tel:+5115550134');
  });

  it('WhatsApp con wa.me y el código de Perú', () => {
    expect(enlaceWhatsapp('955501340')).toBe('https://wa.me/51955501340');
  });

  it('correo con mailto:', () => {
    expect(enlaceCorreo('hola@donlucho.pe')).toBe('mailto:hola@donlucho.pe');
  });
});
