import { ErrorAdmin } from '../models/error-admin';
import type { NuevaSerie } from '../models/serie';
import { errorDeCampo } from './errores-alta-serie';

const B002: NuevaSerie = {
  empresaId: 'e-sabores',
  sucursalId: 's-cayma',
  unidadId: null,
  tipo: 'BOLETA',
  serie: 'B002',
  digitos: 8,
  reinicio: 'NUNCA',
  ultimoNumero: 0,
};
const error = (codigo: string, mensaje: string, estado = 400) => new ErrorAdmin(codigo, mensaje, estado);

describe('errorDeCampo (spec 60)', () => {
  it('SERIE_DUPLICADA va bajo Serie con el tipo en palabras', () => {
    expect(errorDeCampo(error('SERIE_DUPLICADA', 'Ya existe la serie B002 de BOLETA en la empresa', 409), B002)).toEqual({
      campo: 'serie',
      mensaje: 'Ya existe la serie B002 de boleta en la empresa',
    });
  });

  it.each([
    ['Las series de factura deben iniciar con F y tener 4 caracteres', 'serie'],
    ['La serie debe tener de 1 a 10 letras mayúsculas o dígitos', 'serie'],
    ['Los comprobantes electrónicos usan 8 dígitos', 'digitos'],
    ['Los dígitos deben estar entre 1 y 10', 'digitos'],
    ['El último número no cabe en 3 dígitos', 'ultimoNumero'],
  ])('SERIE_INVALIDA «%s» va bajo %s', (mensaje, campo) => {
    expect(errorDeCampo(error('SERIE_INVALIDA', mensaje), B002)).toEqual({ campo, mensaje });
  });

  it.each([
    ['La unidad no pertenece a la sucursal', 'unidadId'],
    ['La sucursal no pertenece a la empresa', 'sucursalId'],
    ['Las series de comprobantes se asocian a una sucursal', 'sucursalId'],
  ])('AMBITO_INVALIDO «%s» va bajo %s', (mensaje, campo) => {
    expect(errorDeCampo(error('AMBITO_INVALIDO', mensaje), B002)).toEqual({ campo, mensaje });
  });

  it('un error que no es de un campo devuelve null', () => {
    expect(errorDeCampo(error('ACTOR_SIN_ALCANCE', 'Sin alcance', 403), B002)).toBeNull();
    expect(errorDeCampo(error('MFA_REQUERIDA', 'Confirma tu identidad', 401), B002)).toBeNull();
  });
});
