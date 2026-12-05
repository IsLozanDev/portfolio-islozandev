import { leerValor, nivelesPermitidos, restriccionesLegibles, valorEditable, valorLegible } from './valor-parametro';

describe('valorLegible (spec 61)', () => {
  it.each([
    ['BOOLEANO', true, 'Sí'],
    ['BOOLEANO', false, 'No'],
    ['NUMERO', 30, '30'],
    ['NUMERO', 1500.5, '1,500.5'],
    ['TEXTO', 'PEN', 'PEN'],
    ['JSON', { BASICO: 200, PRO: 500 }, '{"BASICO":200,"PRO":500}'],
  ] as const)('%s %j se lee «%s»', (tipo, valor, esperado) => {
    expect(valorLegible(tipo, valor)).toBe(esperado);
  });
});

describe('restriccionesLegibles: subconjunto de JSON Schema del spec 09', () => {
  it.each([
    ['sin esquema', 'NUMERO', null, 'Sin restricciones'],
    ['esquema vacío', 'TEXTO', {}, 'Sin restricciones'],
    ['type + minimum + maximum', 'NUMERO', { type: 'integer', minimum: 1, maximum: 90 }, 'Número entero entre 1 y 90'],
    ['minimum', 'NUMERO', { type: 'number', minimum: 0 }, 'Número mayor o igual a 0'],
    ['maximum', 'NUMERO', { maximum: 20 }, 'Número menor o igual a 20'],
    ['type', 'NUMERO', { type: 'integer' }, 'Número entero'],
    ['enum', 'TEXTO', { enum: ['a', 'b', 'c'] }, 'Uno de: a, b, c'],
    ['minLength + maxLength', 'TEXTO', { minLength: 3, maxLength: 5 }, 'Entre 3 y 5 caracteres'],
    ['minLength', 'TEXTO', { minLength: 3 }, 'Al menos 3 caracteres'],
    ['maxLength', 'TEXTO', { maxLength: 5 }, 'Como máximo 5 caracteres'],
    ['pattern', 'TEXTO', { pattern: '^[A-Z]{3}$' }, 'Formato: ^[A-Z]{3}$'],
    [
      'properties + required',
      'JSON',
      { type: 'object', properties: { BASICO: { type: 'integer' }, PRO: { type: 'integer' }, EMPRESA: { type: 'integer' } }, required: ['BASICO', 'PRO', 'EMPRESA'] },
      'Campos: BASICO, PRO, EMPRESA',
    ],
    ['required sin properties', 'JSON', { type: 'object', required: ['mesas'] }, 'Campos: mesas'],
    ['items', 'JSON', { type: 'array', items: { type: 'string' } }, 'Lista de elementos'],
    ['varias a la vez', 'TEXTO', { minLength: 3, pattern: '^[A-Z]+$' }, 'Al menos 3 caracteres. Formato: ^[A-Z]+$'],
    ['una palabra clave desconocida', 'NUMERO', { minimum: 1, multipleOf: 5 }, 'Ver restricciones en la API'],
  ] as const)('%s', (_caso, tipo, esquema, esperado) => {
    expect(restriccionesLegibles(tipo, esquema)).toBe(esperado);
  });
});

describe('leerValor: solo el tipo y la sintaxis', () => {
  it.each([
    ['NUMERO', '120', 120],
    ['NUMERO', ' 7.5 ', 7.5],
    ['TEXTO', 'PEN', 'PEN'],
    ['BOOLEANO', true, true],
    ['BOOLEANO', false, false],
    ['JSON', '{"BASICO": 200}', { BASICO: 200 }],
    ['JSON', '[1, 2]', [1, 2]],
  ] as const)('%s %j se convierte', (tipo, entrada, valor) => {
    expect(leerValor(tipo, entrada)).toEqual({ valido: true, valor });
  });

  it.each([
    ['NUMERO', 'treinta', 'Se esperaba un número'],
    ['NUMERO', '', 'Se esperaba un número'],
    ['NUMERO', '1e999', 'Se esperaba un número'],
    ['BOOLEANO', 'true', 'Se esperaba Sí o No'],
    ['JSON', '12', 'Se esperaba un objeto o una lista JSON'],
    ['JSON', 'null', 'Se esperaba un objeto o una lista JSON'],
  ] as const)('%s %j da «%s»', (tipo, entrada, error) => {
    expect(leerValor(tipo, entrada)).toEqual({ valido: false, error });
  });

  it('un JSON roto dice dónde está el error', () => {
    expect(leerValor('JSON', '{"BASICO": 200,}')).toEqual({ valido: false, error: 'El JSON no es válido: posición 15' });
  });

  it('no valida el esquema: 120 pasa aunque el rango sea de 1 a 90', () => {
    expect(leerValor('NUMERO', '120')).toEqual({ valido: true, valor: 120 });
  });
});

describe('nivelesPermitidos (TR-CA-081)', () => {
  it.each([
    ['TENANT', ['TENANT']],
    ['EMPRESA', ['TENANT', 'EMPRESA']],
    ['SUCURSAL', ['TENANT', 'EMPRESA', 'SUCURSAL']],
  ] as const)('hasta %s ofrece %j', (maximo, niveles) => {
    expect(nivelesPermitidos(maximo)).toEqual(niveles);
  });

  it('hasta Empresa no incluye Sucursal', () => {
    expect(nivelesPermitidos('EMPRESA')).not.toContain('SUCURSAL');
  });
});

describe('valorEditable: el valor como entra al formulario (spec 61)', () => {
  it.each([
    ['BOOLEANO', true, true],
    ['BOOLEANO', null, false],
    ['NUMERO', 1500.5, '1500.5'],
    ['TEXTO', 'PEN', 'PEN'],
    ['JSON', { BASICO: 200 }, '{\n  "BASICO": 200\n}'],
  ] as const)('%s %j entra como %j', (tipo, valor, esperado) => {
    expect(valorEditable(tipo, valor)).toBe(esperado);
  });
});
