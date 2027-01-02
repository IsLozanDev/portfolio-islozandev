import { readFile } from 'node:fs/promises';
import { Manifiesto, type RolManifiesto } from '../src/domain/manifiesto.js';

describe('Manifiesto PLAT 1.55.0: roles PLAT_CAJA (spec SP-03) y PLAT_SUPERVISOR_CAJA (spec SP-19)', () => {
  let manifiesto: Manifiesto;
  let caja: RolManifiesto | undefined;
  let supervisor: RolManifiesto | undefined;
  let sensibles: string[];

  beforeAll(async () => {
    manifiesto = Manifiesto.leer(JSON.parse(await readFile(new URL('../manifiesto/plat.manifiesto.json', import.meta.url), 'utf8')));
    caja = manifiesto.roles.find((rol) => rol.codigo === 'PLAT_CAJA');
    supervisor = manifiesto.roles.find((rol) => rol.codigo === 'PLAT_SUPERVISOR_CAJA');
    sensibles = manifiesto.permisos.filter((permiso) => permiso.sensible).map((permiso) => permiso.codigo);
  });

  it('tiene exactamente los diez permisos que necesita una caja: sin nota de crédito, baja ni configuración', () => {
    expect(manifiesto.version).toBe('1.55.0');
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
    expect(caja?.permisos.filter((codigo) => sensibles.includes(codigo))).toEqual([]);
  });

  it('el supervisor tiene los diez de la caja y la nota de crédito, su único permiso sensible', () => {
    expect(supervisor?.nombre).toBe('Supervisor de caja');
    expect(supervisor?.permisos).toEqual([...caja!.permisos, 'plat.fe.nota_credito']);
    expect(supervisor?.permisos.filter((codigo) => sensibles.includes(codigo))).toEqual(['plat.fe.nota_credito']);
  });
});
