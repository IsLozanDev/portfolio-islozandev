import { jest } from '@jest/globals';
import { GeocodificacionNoDisponibleError } from '../src/domain/errores.js';
import { GeocodificadorNominatim, URL_NOMINATIM_PUBLICO } from '../src/infrastructure/nominatim/geocodificador.nominatim.js';

const CONTACTO = 'soporte@ejemplo.pe';
const LA_MAR = { display_name: '1234, Avenida La Mar, Miraflores, Lima, Perú', lat: '-12.11658312', lon: '-77.04321549', importance: 0.4 };

interface Pedido {
  url: URL;
  opciones: RequestInit;
}

function fetchQueResponde(respuesta: () => Promise<Response>) {
  const pedidos: Pedido[] = [];
  const pedir = (async (url: URL, opciones: RequestInit) => {
    pedidos.push({ url, opciones });
    return respuesta();
  }) as unknown as typeof fetch;
  return { pedir, pedidos };
}

const json = (cuerpo: unknown, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status });

describe('GeocodificadorNominatim (84h)', () => {
  it('pide /search con jsonv2, limit 5, el país, español y el User-Agent con contacto', async () => {
    const { pedir, pedidos } = fetchQueResponde(json([LA_MAR]));
    await new GeocodificadorNominatim({ contacto: CONTACTO, fetch: pedir }).buscar('Av. La Mar 1234, Miraflores', 'pe');

    const [{ url, opciones }] = pedidos;
    expect(`${url.origin}${url.pathname}`).toBe(`${URL_NOMINATIM_PUBLICO}/search`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'Av. La Mar 1234, Miraflores',
      format: 'jsonv2',
      limit: '5',
      countrycodes: 'pe',
      'accept-language': 'es',
    });
    expect((opciones.headers as Record<string, string>)['User-Agent']).toBe(`Vitrina-CMS/1.0 (+${CONTACTO})`);
    expect(opciones.signal).toBeInstanceOf(AbortSignal);
  });

  it('usa la URL base de las opciones, sin barra repetida', async () => {
    const { pedir, pedidos } = fetchQueResponde(json([]));
    await new GeocodificadorNominatim({ contacto: CONTACTO, urlBase: 'https://geo.interno.pe/', fetch: pedir }).buscar('Jr. de la Unión 300', 'pe');
    expect(pedidos[0].url.href.startsWith('https://geo.interno.pe/search?')).toBe(true);
  });

  it('toma nombre, latitud y longitud, redondeadas a 6 decimales', async () => {
    const { pedir } = fetchQueResponde(json([LA_MAR]));
    const lugares = await new GeocodificadorNominatim({ contacto: CONTACTO, fetch: pedir }).buscar('Av. La Mar 1234', 'pe');
    expect(lugares).toEqual([{ nombre: LA_MAR.display_name, latitud: -12.116583, longitud: -77.043215 }]);
  });

  it('devuelve como máximo 5 lugares', async () => {
    const { pedir } = fetchQueResponde(json(Array.from({ length: 7 }, () => LA_MAR)));
    expect(await new GeocodificadorNominatim({ contacto: CONTACTO, fetch: pedir }).buscar('Av. La Mar', 'pe')).toHaveLength(5);
  });

  it('sin coincidencias devuelve una lista vacía', async () => {
    const { pedir } = fetchQueResponde(json([]));
    expect(await new GeocodificadorNominatim({ contacto: CONTACTO, fetch: pedir }).buscar('Calle que no existe', 'pe')).toEqual([]);
  });

  it.each([
    ['un estado 5xx', json({ error: 'caído' }, 503)],
    ['un 429 del proveedor', json({ error: 'demasiados' }, 429)],
    ['un cuerpo que no es una lista', json({ error: 'raro' })],
    ['un error de red', async () => Promise.reject(new TypeError('fetch failed'))],
    ['el tiempo agotado', async () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))],
  ])('%s es «no disponible»', async (_caso, respuesta) => {
    const { pedir } = fetchQueResponde(respuesta);
    await expect(new GeocodificadorNominatim({ contacto: CONTACTO, fetch: pedir }).buscar('Av. La Mar', 'pe')).rejects.toBeInstanceOf(GeocodificacionNoDisponibleError);
  });

  it('corta el pedido a los 5 s', async () => {
    const tiempoAgotado = jest.spyOn(AbortSignal, 'timeout');
    try {
      const { pedir } = fetchQueResponde(json([]));
      await new GeocodificadorNominatim({ contacto: CONTACTO, fetch: pedir }).buscar('Av. La Mar', 'pe');
      expect(tiempoAgotado).toHaveBeenCalledWith(5_000);
    } finally {
      tiempoAgotado.mockRestore();
    }
  });
});
