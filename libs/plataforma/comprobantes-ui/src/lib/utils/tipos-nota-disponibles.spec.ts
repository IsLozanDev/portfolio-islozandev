import { tieneNotasPrevias, tipoInicial, tiposNotaDisponibles } from './tipos-nota-disponibles';

const bloqueados = (total: string, saldo: string) =>
  tiposNotaDisponibles(total, saldo)
    .filter((tipo) => tipo.bloqueado)
    .map((tipo) => tipo.codigo);

describe('tipos de nota disponibles (spec 58b)', () => {
  it('sin notas previas están los ocho tipos y ninguno bloqueado', () => {
    const tipos = tiposNotaDisponibles('844.88', '844.88');

    expect(tipos.map((tipo) => tipo.codigo)).toEqual(['01', '02', '03', '04', '05', '06', '07', '09']);
    expect(bloqueados('844.88', '844.88')).toEqual([]);
  });

  it('con saldo menor que el total, 01, 02 y 06 quedan bloqueados', () => {
    expect(tieneNotasPrevias('844.88', '120.00')).toBe(true);
    expect(bloqueados('844.88', '120.00')).toEqual(['01', '02', '06']);
  });

  it('el saldo se compara como decimal, no como texto: 1000.00 frente a 999.99', () => {
    expect(tieneNotasPrevias('1000.00', '999.99')).toBe(true);
    expect(tieneNotasPrevias('999.99', '999.99')).toBe(false);
  });

  it('tipoInicial: 07 por defecto, el de ?tipo= si existe y no está bloqueado', () => {
    const libres = tiposNotaDisponibles('844.88', '844.88');
    const conNotas = tiposNotaDisponibles('844.88', '120.00');

    expect(tipoInicial(null, libres)).toBe('07');
    expect(tipoInicial('01', libres)).toBe('01');
    expect(tipoInicial('01', conNotas)).toBe('07');
    expect(tipoInicial('08', libres)).toBe('07');
  });
});
