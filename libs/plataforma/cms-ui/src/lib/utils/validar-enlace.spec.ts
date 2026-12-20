import { FormControl } from '@angular/forms';
import { validadorEnlace } from './validar-enlace';

describe('validadorEnlace', () => {
  it.each(['/carta', 'https://ejemplo.pe/reservas', 'mailto:hola@ejemplo.pe', 'tel:+51 1 555 0134', ''])('acepta «%s»', (enlace) => {
    expect(new FormControl(enlace, validadorEnlace).errors).toBeNull();
  });

  it.each(['carta', '//otro.host', 'http://ejemplo.pe', 'javascript:alert(1)', `/${'a'.repeat(2000)}`])('rechaza «%s»', (enlace) => {
    expect(new FormControl(enlace, validadorEnlace).errors).toEqual({ enlace: true });
  });
});
