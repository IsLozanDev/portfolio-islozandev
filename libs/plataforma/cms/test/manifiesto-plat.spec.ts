import { readFile } from 'node:fs/promises';
import { RegistrarDefiniciones, ValidadorEsquemaAjv } from '@vitrina/plataforma/parametros';
import { PARAMETRO_DOMINIOS_BASE } from '../src/application/ports/dominios-base.js';
import { PARAMETRO_PAIS_GEOCODIFICACION } from '../src/application/ports/pais-geocodificacion.js';
import { PERMISOS_CMS } from '../src/domain/permisos-cms.js';

const RUTA_MANIFIESTO = new URL('../../seguridad/manifiesto/plat.manifiesto.json', import.meta.url);

describe('Manifiesto PLAT 1.51.0: parte de cms (specs 83, 83b, 84 y 84b)', () => {
  interface Manifiesto {
    version: string;
    modulos: { codigo: string; orden: number }[];
    opciones: { codigo: string; modulo: string; padre: string | null; ruta?: string; orden: number; permisos: string[] }[];
    permisos: { codigo: string; alcance_minimo: string; sensible: boolean }[];
    roles_predefinidos: { codigo: string; permisos: string[] }[];
    parametros: unknown[];
  }
  let manifiesto: Manifiesto;
  const registrar = new RegistrarDefiniciones({ transaccion: async () => Promise.reject(new Error('sin base')) }, new ValidadorEsquemaAjv());
  const dominiosBase = () =>
    registrar.validar({ productoCodigo: 'PLAT', parametros: manifiesto.parametros }).find((definicion) => definicion.codigo === PARAMETRO_DOMINIOS_BASE);

  beforeAll(async () => {
    manifiesto = JSON.parse(await readFile(RUTA_MANIFIESTO, 'utf8'));
  });

  it('está en la versión 1.51.0 y declara los permisos del sitio y de páginas con alcance TENANT, no sensibles, en PLAT_PROPIETARIO', () => {
    expect(manifiesto.version).toBe('1.51.0');
    const deCms = manifiesto.permisos.filter((permiso) => /^plat\.(sitio|pagina)\./.test(permiso.codigo));
    expect(deCms.map((permiso) => [permiso.codigo, permiso.alcance_minimo, permiso.sensible])).toEqual([
      [PERMISOS_CMS.consultar, 'TENANT', false],
      [PERMISOS_CMS.configurar, 'TENANT', false],
      [PERMISOS_CMS.consultarPaginas, 'TENANT', false],
      [PERMISOS_CMS.editarPaginas, 'TENANT', false],
    ]);
    const propietario = manifiesto.roles_predefinidos.find((rol) => rol.codigo === 'PLAT_PROPIETARIO');
    expect(propietario?.permisos).toEqual(expect.arrayContaining(Object.values(PERMISOS_CMS)));
  });

  it('specs 83b y 84b: menú «Sitio web > Sitio y dominio» con plat.sitio.consultar y «Páginas» con plat.pagina.consultar, antes de «Consola»', () => {
    const ordenDeModulo = (codigo: string) => manifiesto.modulos.find((modulo) => modulo.codigo === codigo)?.orden;
    expect([ordenDeModulo('facturacion'), ordenDeModulo('contenidos'), ordenDeModulo('consola')]).toEqual([4, 5, 6]);

    const deContenidos = manifiesto.opciones.filter((opcion) => opcion.modulo === 'contenidos');
    expect(deContenidos).toEqual([
      expect.objectContaining({ codigo: 'plat.contenidos', padre: null, orden: 5, permisos: [] }),
      expect.objectContaining({ codigo: 'plat.contenidos.sitio', padre: 'plat.contenidos', ruta: '/admin/sitio', orden: 1, permisos: [PERMISOS_CMS.consultar] }),
      expect.objectContaining({
        codigo: 'plat.contenidos.paginas',
        padre: 'plat.contenidos',
        ruta: '/admin/paginas',
        orden: 2,
        permisos: [PERMISOS_CMS.consultarPaginas],
      }),
    ]);
    expect(manifiesto.opciones.find((opcion) => opcion.codigo === 'plat.consola')?.orden).toBe(6);
  });

  it('plat.cms.dominios_base es JSON no editable con REST y PSI por defecto', () => {
    expect(dominiosBase()).toMatchObject({
      tipo: 'JSON',
      editable: false,
      alcanceMaximo: 'TENANT',
      valorDefecto: { REST: 'sazonpos.pe', PSI: 'psicoagenda.pe' },
    });
  });

  it('su esquema acepta un dominio por producto y rechaza uno con mayúsculas o sin punto', () => {
    const validador = new ValidadorEsquemaAjv();
    const esquema = dominiosBase()?.esquema ?? {};
    const error = (valor: unknown) => validador.validar(esquema, valor);

    expect(error({ REST: 'sazonpos.pe', GYM: 'gym.com.pe' })).toBeNull();
    expect(error({ REST: 'SazonPos.pe' })).not.toBeNull();
    expect(error({ PSI: 'localhost' })).not.toBeNull();
  });

  it('84h: plat.cms.geocodificacion_pais es TEXTO no editable, "pe" por defecto, y solo acepta dos letras en minúsculas', () => {
    const pais = registrar.validar({ productoCodigo: 'PLAT', parametros: manifiesto.parametros }).find((definicion) => definicion.codigo === PARAMETRO_PAIS_GEOCODIFICACION);
    expect(pais).toMatchObject({ tipo: 'TEXTO', editable: false, alcanceMaximo: 'TENANT', valorDefecto: 'pe' });

    const validador = new ValidadorEsquemaAjv();
    const error = (valor: unknown) => validador.validar(pais?.esquema ?? {}, valor);
    expect(error('cl')).toBeNull();
    expect(error('PE')).not.toBeNull();
    expect(error('per')).not.toBeNull();
  });
});
