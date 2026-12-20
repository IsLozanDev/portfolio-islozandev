import { enlaceComoLlegar } from './enlace-como-llegar';

describe('enlaceComoLlegar (spec 84g)', () => {
  it('arma la ruta de Google Maps hasta las coordenadas', () => {
    expect(enlaceComoLlegar({ latitud: -12.1166, longitud: -77.0432 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-12.1166,-77.0432',
    );
  });
});
