import { readFile } from 'node:fs/promises';
import { Manifiesto, type RolManifiesto } from '../src/domain/manifiesto.js';

describe('Manifiesto PLAT 1.54.0: rol PLAT_CAJA (spec SP-03)', () => {
  let manifiesto: Manifiesto;
  let caja: RolManifiesto | undefined;

  beforeAll(async () => {
    manifiesto = Manifiesto.leer(JSON.parse(await readFile(new URL('../manifiesto/plat.manifiesto.json', import.meta.url), 'utf8')));
    caja = manifiesto.roles.find((rol) => rol.codigo === 'PLAT_CAJA');
  });

  it('tiene exactamente los diez permisos que necesita una caja: sin nota de crédito, baja ni configuración', () => {
    expect(manifiesto.version).toBe('1.54.0');
    expect(caja).toEqual({
      codigo: 'PLAT_CAJA',
      nombre: 'Caja de comercio',
      permisos: [
        'plat.sesion.contexto',
        'plat.fe.emitir',
        'plat.fe.consultar',
        'plat.fe.pdf',
        'plat.fe.entregar',
        'plat.identidad.validar',
        'plat.identidad.consultar',
        'plat.persona.leer',
        'plat.persona.registrar',
        'plat.catalogo.leer',
      ],
    });
  });

  it('no lleva ningún permiso sensible: el cajero trabaja sin MFA en la plataforma', () => {
    const sensibles = manifiesto.permisos.filter((permiso) => permiso.sensible).map((permiso) => permiso.codigo);
    expect(caja?.permisos.filter((codigo) => sensibles.includes(codigo))).toEqual([]);
  });
});
