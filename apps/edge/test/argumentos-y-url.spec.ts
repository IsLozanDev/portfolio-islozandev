import { leerComando } from '../src/cli/argumentos.js';
import { urlDeApi } from '../src/conexion/url-api.js';

describe('Argumentos', () => {
  it('lee los tres comandos', () => {
    expect(leerComando(['enrolar', '--codigo', 'K7M2-Q9XP', '--url', 'https://api.test', '--nombre', 'CAJA'])).toEqual({
      nombre: 'enrolar',
      codigo: 'K7M2-Q9XP',
      url: 'https://api.test',
      equipo: 'CAJA',
      reemplazar: false,
    });
    expect(leerComando(['ejecutar'])).toEqual({ nombre: 'ejecutar' });
    expect(leerComando(['estado'])).toEqual({ nombre: 'estado' });
  });

  it.each([[[]], [['otro']], [['enrolar']], [['enrolar', '--codigo', 'A']], [['ejecutar', 'algo']], [['estado', '--rara']]])('con %j muestra el uso', (argumentos) => {
    expect(() => leerComando(argumentos)).toThrow('Uso:');
  });
});

describe('URL de la API', () => {
  it.each([
    ['https://api.vitrina.test/v1/', 'https://api.vitrina.test'],
    ['http://localhost:3000', 'http://localhost:3000'],
    ['http://127.0.0.1:3000/', 'http://127.0.0.1:3000'],
  ])('acepta %s', (texto, origen) => {
    expect(urlDeApi(texto)).toBe(origen);
  });

  it.each(['http://api.vitrina.test', 'http://localhost.atacante.test', 'ftp://localhost', 'api.vitrina.test', ''])('rechaza «%s»', (texto) => {
    expect(() => urlDeApi(texto)).toThrow(/URL/);
  });
});
