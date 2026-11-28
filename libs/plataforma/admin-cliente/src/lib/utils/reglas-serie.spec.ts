import type { NuevaSerie, TipoSerie } from '../models/serie';
import { digitosFijos, errorDeCodigo, errorDeDigitos, errorDeUltimoNumero, grupoDeTipo, seriesDeNotas, siguienteFormateado } from './reglas-serie';

const FORMATO_GENERAL = 'La serie debe tener de 1 a 10 letras mayúsculas o dígitos';
const FORMATO_BOLETA = 'Las series de boleta deben iniciar con B y tener 4 caracteres';
const FORMATO_NOTAS = 'Las series de notas deben iniciar con F o B y tener 4 caracteres';

describe('reglas de serie (TR-RN-017, mismos casos que serie.spec.ts del spec 10)', () => {
  it.each([
    ['BOLETA', 'COMPROBANTES'],
    ['NOTA_DEBITO', 'COMPROBANTES'],
    ['TICKET', 'OTROS'],
    ['HC', 'OTROS'],
  ] as const)('%s es del grupo %s', (tipo, grupo) => {
    expect(grupoDeTipo(tipo)).toBe(grupo);
  });

  it('los comprobantes usan 8 dígitos fijos y los demás tipos no los fijan', () => {
    expect(digitosFijos('FACTURA')).toBe(8);
    expect(digitosFijos('NOTA_CREDITO')).toBe(8);
    expect(digitosFijos('KARDEX')).toBeNull();
  });

  it('TR-CA-091: «B001» como factura da el mensaje exacto del servidor', () => {
    expect(errorDeCodigo('FACTURA', 'B001')).toBe('Las series de factura deben iniciar con F y tener 4 caracteres');
  });

  it.each([
    ['vacía', 'TICKET', ''],
    ['en minúsculas', 'TICKET', 'a01'],
    ['de más de 10', 'TICKET', 'ABCDEFGHIJK'],
    ['con guion', 'TICKET', 'A-1'],
  ])('rechaza una serie %s', (_caso, tipo, codigo) => {
    expect(errorDeCodigo(tipo as TipoSerie, codigo)).toBe(FORMATO_GENERAL);
  });

  it('una boleta que no empieza con B o no tiene 4 caracteres se rechaza', () => {
    expect(errorDeCodigo('BOLETA', 'F002')).toBe(FORMATO_BOLETA);
    expect(errorDeCodigo('BOLETA', 'B02')).toBe(FORMATO_BOLETA);
  });

  it('las notas aceptan F### y B### y rechazan otra letra', () => {
    expect(errorDeCodigo('NOTA_CREDITO', 'FC01')).toBeNull();
    expect(errorDeCodigo('NOTA_DEBITO', 'BD01')).toBeNull();
    expect(errorDeCodigo('NOTA_CREDITO', 'NC01')).toBe(FORMATO_NOTAS);
  });

  it('acepta códigos válidos', () => {
    expect(errorDeCodigo('BOLETA', 'B002')).toBeNull();
    expect(errorDeCodigo('EXPEDIENTE', 'EXP2026')).toBeNull();
  });

  it.each([0, 11, 2.5])('rechaza %p dígitos', (digitos) => {
    expect(errorDeDigitos(digitos)).toBe('Los dígitos deben estar entre 1 y 10');
  });

  it.each([-1, 1000, 1.5])('rechaza el último número %p con 3 dígitos', (ultimoNumero) => {
    expect(errorDeUltimoNumero(ultimoNumero, 3)).toBe('El último número no cabe en 3 dígitos');
  });

  it('acepta el máximo que cabe en sus dígitos', () => {
    expect(errorDeUltimoNumero(999, 3)).toBeNull();
    expect(errorDeUltimoNumero(0, 8)).toBeNull();
  });

  it('la vista previa formatea el siguiente número con sus dígitos', () => {
    expect(siguienteFormateado('B002', 0, 8)).toBe('B002-00000001');
    expect(siguienteFormateado('A', 342, 3)).toBe('A-343');
  });

  it('las series de notas copian código, ámbito, dígitos y reinicio, y empiezan en 0', () => {
    const factura: NuevaSerie = {
      empresaId: 'e-sabores',
      sucursalId: 's-cayma',
      unidadId: null,
      tipo: 'FACTURA',
      serie: 'F003',
      digitos: 8,
      reinicio: 'ANUAL',
      ultimoNumero: 120,
    };
    const comun = { empresaId: 'e-sabores', sucursalId: 's-cayma', unidadId: null, serie: 'F003', digitos: 8, reinicio: 'ANUAL', ultimoNumero: 0 };

    expect(seriesDeNotas(factura)).toEqual([
      { ...comun, tipo: 'NOTA_CREDITO' },
      { ...comun, tipo: 'NOTA_DEBITO' },
    ]);
  });
});
