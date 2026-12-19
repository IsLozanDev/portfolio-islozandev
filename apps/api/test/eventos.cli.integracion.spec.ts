import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { DECLARACIONES_PLATAFORMA } from '@vitrina/plataforma/eventos-arranque';
import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { eventosCli } from '../src/cli/eventos.cli.js';
import { aplicarManifiestoCli } from '../src/cli/manifiesto.cli.js';
import { crearBaseTemporal, describeConDb, type BaseTemporal } from './support/temp-db.js';

const texto = { type: 'string' };
const ESQUEMA_PEDIDO_V1 = { type: 'object', properties: { mesa: texto }, required: ['mesa'] };
const ESQUEMA_PEDIDO_V2 = { type: 'object', properties: { mesa: texto, nota: texto }, required: ['mesa'] };

const manifiestoRest = (version: string, eventos: object[]) => ({
  producto_codigo: 'REST',
  nombre: 'Restaurantes',
  version,
  modulos: [],
  opciones: [],
  permisos: [],
  roles_predefinidos: [],
  eventos,
});

describeConDb('CLI eventos:registrar y sección eventos del manifiesto contra PostgreSQL 16 (spec 72)', () => {
  let base: BaseTemporal;
  let dataSource: DataSource;
  let carpeta: string;
  let env: NodeJS.ProcessEnv;
  const salida = () => {
    const registro = { logs: [] as string[], errores: [] as string[], log: (mensaje: string) => registro.logs.push(mensaje), error: (mensaje: string) => registro.errores.push(mensaje) };
    return registro;
  };
  const registrados = (productor: string): Promise<{ clave: string; publico: boolean }[]> =>
    dataSource.query(`SELECT event_type || '@' || schema_version AS clave, publico FROM sync.esquema_evento WHERE productor = $1 ORDER BY event_type, schema_version`, [productor]);
  const correr = async (args: string[], declaraciones?: readonly DeclaracionEvento[]) => {
    const registro = salida();
    const codigo = await eventosCli(args, env, registro, { declaraciones });
    return { codigo, errores: registro.errores, resumen: registro.logs.length > 0 ? JSON.parse(registro.logs[0]) : null };
  };
  const aplicar = async (nombre: string, manifiesto: object) => {
    const ruta = join(carpeta, nombre);
    await writeFile(ruta, JSON.stringify(manifiesto));
    const registro = salida();
    const codigo = await aplicarManifiestoCli([ruta], env, registro);
    return { codigo, errores: registro.errores, eventos: registro.logs.length > 0 ? JSON.parse(registro.logs[0]).eventos : null };
  };

  beforeAll(async () => {
    base = await crearBaseTemporal();
    env = { DATABASE_URL: base.url };
    dataSource = await new DataSource({ type: 'postgres', url: base.url }).initialize();
    carpeta = await mkdtemp(join(tmpdir(), 'eventos-cli-'));
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await base?.borrar();
    if (carpeta) await rm(carpeta, { recursive: true, force: true });
  });

  test('--verificar decide sin escribir', async () => {
    const { codigo, resumen } = await correr(['registrar', '--verificar']);

    expect(codigo).toBe(0);
    expect(resumen).toMatchObject({ cambios: DECLARACIONES_PLATAFORMA.length, sin_cambio: 0, solo_verificado: true });
    expect(await registrados('PLAT')).toEqual([]);
  });

  test('registra las declaraciones de la plataforma y la segunda corrida informa 0 cambios (TR-RNF-120)', async () => {
    const primera = await correr(['registrar']);
    const segunda = await correr(['registrar']);

    expect([primera.codigo, primera.resumen.cambios, primera.resumen.sin_cambio]).toEqual([0, DECLARACIONES_PLATAFORMA.length, 0]);
    expect(segunda).toEqual({ codigo: 0, errores: [], resumen: { cambios: 0, nuevas: [], sin_cambio: DECLARACIONES_PLATAFORMA.length, solo_verificado: false } });
    expect(await registrados('PLAT')).toHaveLength(DECLARACIONES_PLATAFORMA.length);
  });

  test('una versión ya registrada con otro esquema sale con 1 sin escribir nada; un hueco de versión, también', async () => {
    const [tenantCreado] = DECLARACIONES_PLATAFORMA.filter(({ tipo }) => tipo === 'tenant.creado');
    const nuevoTipo: DeclaracionEvento = { ...tenantCreado, tipo: 'tenant.archivado' };
    const cambiada: DeclaracionEvento = { ...tenantCreado, esquema: { type: 'object', properties: {}, required: [] } };
    const conHueco: DeclaracionEvento = { ...tenantCreado, version: 3 };

    const porCambio = await correr(['registrar'], [nuevoTipo, cambiada]);
    const porHueco = await correr(['registrar'], [nuevoTipo, conHueco]);

    expect([porCambio.codigo, porHueco.codigo]).toEqual([1, 1]);
    expect(porCambio.errores).toEqual([expect.stringMatching(/^ESQUEMAS_RECHAZADOS: .*tenant\.creado@1 DIFIERE/)]);
    expect(porHueco.errores).toEqual([expect.stringMatching(/^ESQUEMAS_RECHAZADOS: .*tenant\.creado@3 HUECO_DE_VERSION/)]);
    expect(await registrados('PLAT')).toHaveLength(DECLARACIONES_PLATAFORMA.length);
  });

  test('un manifiesto con sección eventos registra sus tipos con productor = producto_codigo; aplicarlo dos veces no cambia nada', async () => {
    const manifiesto = manifiestoRest('1.0.0', [{ tipo: 'pedido.creado', schema_version: 1, esquema: ESQUEMA_PEDIDO_V1, publico: true }]);

    const primera = await aplicar('rest-1.0.0.json', manifiesto);
    const segunda = await aplicar('rest-1.0.0.json', manifiesto);

    expect(primera).toEqual({ codigo: 0, errores: [], eventos: { nuevas: ['pedido.creado@1'], sin_cambio: 0 } });
    expect(segunda).toEqual({ codigo: 0, errores: [], eventos: { nuevas: [], sin_cambio: 1 } });
    expect(await registrados('REST')).toEqual([{ clave: 'pedido.creado@1', publico: true }]);
  });

  test('la versión siguiente del manifiesto suma v2 compatible; una v3 incompatible sale con 1 y no la registra', async () => {
    const v1 = { tipo: 'pedido.creado', schema_version: 1, esquema: ESQUEMA_PEDIDO_V1, publico: true };
    const v2 = { tipo: 'pedido.creado', schema_version: 2, esquema: ESQUEMA_PEDIDO_V2, publico: true };
    const v3SinMesa = { tipo: 'pedido.creado', schema_version: 3, esquema: { type: 'object', properties: { nota: texto }, required: [] }, publico: true };

    const compatible = await aplicar('rest-1.1.0.json', manifiestoRest('1.1.0', [v1, v2]));
    const incompatible = await aplicar('rest-1.2.0.json', manifiestoRest('1.2.0', [v1, v2, v3SinMesa]));

    expect(compatible.eventos).toEqual({ nuevas: ['pedido.creado@2'], sin_cambio: 1 });
    expect(incompatible.codigo).toBe(1);
    expect(incompatible.errores).toEqual([expect.stringMatching(/^ESQUEMAS_RECHAZADOS: .*pedido\.creado@3 INCOMPATIBLE: mesa CAMPO_OBLIGATORIO_ELIMINADO/)]);
    expect((await registrados('REST')).map(({ clave }) => clave)).toEqual(['pedido.creado@1', 'pedido.creado@2']);
  });
});
