import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import { aplicarManifiestoCli } from '../src/cli/manifiesto.cli.js';
import { crearBaseTemporal, describeConDb, type BaseTemporal } from './support/temp-db.js';

// La conexión se abre después de validar: estos casos no necesitan base y la URL no se usa.
const ENV = { DATABASE_URL: 'postgres://nadie:nada@127.0.0.1:1/ninguna' };

describe('CLI manifiesto:aplicar', () => {
  let dir: string;
  const salida = () => {
    const s = { logs: [] as string[], errores: [] as string[], log: (m: string) => s.logs.push(m), error: (m: string) => s.errores.push(m) };
    return s;
  };
  const archivo = async (nombre: string, contenido: string) => {
    const ruta = join(dir, nombre);
    await writeFile(ruta, contenido);
    return ruta;
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'manifiesto-'));
  });

  it('sin archivo muestra el uso y sale con 1', async () => {
    const s = salida();
    expect(await aplicarManifiestoCli([], ENV, s)).toBe(1);
    expect(s.errores).toEqual(['Uso: manifiesto:aplicar <archivo.json> [--remoto]']);
  });

  it('sin --remoto usa DATABASE_URL aunque exista DATABASE_MIGRATION_URL', async () => {
    const s = salida();
    expect(await aplicarManifiestoCli(['m.json'], { DATABASE_MIGRATION_URL: 'postgres://x@remoto/db' }, s)).toBe(1);
    expect(s.errores).toEqual(['Falta DATABASE_URL. Copia .env.example a .env.']);
  });

  it('con --remoto exige DATABASE_MIGRATION_URL e imprime el destino', async () => {
    const s = salida();
    expect(await aplicarManifiestoCli(['m.json', '--remoto'], ENV, s)).toBe(1);
    expect(s.errores).toEqual(['Falta DATABASE_MIGRATION_URL. Copia .env.example a .env.']);

    const r = salida();
    const env = { DATABASE_MIGRATION_URL: 'postgres://nadie:nada@pooler.ejemplo.com:5432/postgres' };
    expect(await aplicarManifiestoCli([await archivo('vacio.json', '{}'), '--remoto'], env, r)).toBe(1);
    expect(r.logs).toEqual(['Destino remoto: pooler.ejemplo.com:5432/postgres']);
    expect(r.logs.join()).not.toContain('nada');
  });

  it('un JSON roto sale con 1', async () => {
    const s = salida();
    expect(await aplicarManifiestoCli([await archivo('roto.json', '{ no es json')], ENV, s)).toBe(1);
    expect(s.errores[0]).toMatch(/^No se pudo leer/);
  });

  it('TR-CA-024: un permiso mal formado sale con 1, lo nombra y no se conecta a la base', async () => {
    const manifiesto = {
      producto_codigo: 'REST',
      nombre: 'Restaurantes',
      version: '1.5.0',
      modulos: [],
      opciones: [],
      permisos: [{ codigo: 'rest-caja-cerrar', descripcion: 'Mal', alcance_minimo: 'SUCURSAL' }],
      roles_predefinidos: [],
    };
    const s = salida();
    expect(await aplicarManifiestoCli([await archivo('malo.json', JSON.stringify(manifiesto))], ENV, s)).toBe(1);
    expect(s.errores).toEqual(['MANIFIESTO_INVALIDO: Manifiesto inválido: permisos[0].codigo: rest-caja-cerrar']);
    expect(s.logs).toEqual([]);
  });

  it('TR-CA-079: un parámetro con defecto «treinta» sale con 1 antes de aplicar seg y no se conecta a la base', async () => {
    const manifiesto = {
      producto_codigo: 'PLAT',
      nombre: 'Plataforma',
      version: '1.2.0',
      modulos: [],
      opciones: [],
      permisos: [],
      roles_predefinidos: [],
      parametros: [{ codigo: 'plat.sesion.minutos_inactividad', descripcion: 'Minutos de inactividad', tipo: 'NUMERO', valor_defecto: 'treinta', alcance_maximo: 'TENANT' }],
    };
    const s = salida();
    expect(await aplicarManifiestoCli([await archivo('parametro-malo.json', JSON.stringify(manifiesto))], ENV, s)).toBe(1);
    expect(s.errores).toEqual(['DEFINICION_INVALIDA: Definición de parámetro inválida: parametros[0].valor_defecto: Se esperaba un valor NUMERO']);
    expect(s.logs).toEqual([]);
  });

  it('spec 61: un parámetro con editable «no» sale con 1 antes de aplicar seg y no se conecta a la base', async () => {
    const manifiesto = {
      producto_codigo: 'PLAT',
      nombre: 'Plataforma',
      version: '1.2.0',
      modulos: [],
      opciones: [],
      permisos: [],
      roles_predefinidos: [],
      parametros: [{ codigo: 'plat.suscripcion.dias_gracia', descripcion: 'Días de gracia', tipo: 'NUMERO', valor_defecto: 5, alcance_maximo: 'TENANT', editable: 'no' }],
    };
    const s = salida();
    expect(await aplicarManifiestoCli([await archivo('parametro-editable-malo.json', JSON.stringify(manifiesto))], ENV, s)).toBe(1);
    expect(s.errores).toEqual(['DEFINICION_INVALIDA: Definición de parámetro inválida: parametros[0].editable: debe ser true o false']);
    expect(s.logs).toEqual([]);
  });

  it('spec 72: un evento mal formado sale con 1, lo nombra y no se conecta a la base', async () => {
    const manifiesto = {
      producto_codigo: 'REST',
      nombre: 'Restaurantes',
      version: '1.5.0',
      modulos: [],
      opciones: [],
      permisos: [],
      roles_predefinidos: [],
      eventos: [{ tipo: 'pedido.creado', schema_version: 0, esquema: { type: 'object' } }],
    };
    const s = salida();
    expect(await aplicarManifiestoCli([await archivo('evento-malo.json', JSON.stringify(manifiesto))], ENV, s)).toBe(1);
    expect(s.errores).toEqual(['MANIFIESTO_INVALIDO: Manifiesto inválido: eventos[0].schema_version: entero de 1 a 32767']);
    expect(s.logs).toEqual([]);
  });

  it('spec 80: un reporte con un permiso no declarado sale con 1 antes de aplicar seg y no se conecta a la base', async () => {
    const manifiesto = {
      producto_codigo: 'PLAT',
      nombre: 'Plataforma',
      version: '1.38.0',
      modulos: [],
      opciones: [],
      permisos: [],
      roles_predefinidos: [],
      reportes: [
        {
          codigo: 'plat.ventas',
          nombre: 'Ventas',
          vista: 'rep_plat.ventas',
          alcance: 'SUCURSAL',
          permiso: 'plat.reporte.ventas',
          datos_personales: false,
          formatos: ['CSV'],
          filtros: [],
          columnas: [{ nombre: 'total', etiqueta: 'Total', tipo: 'MONEDA' }],
          orden: [{ columna: 'total', direccion: 'ASC' }],
        },
      ],
    };
    const s = salida();
    expect(await aplicarManifiestoCli([await archivo('reporte-malo.json', JSON.stringify(manifiesto))], ENV, s)).toBe(1);
    expect(s.errores).toEqual([
      'DEFINICION_REPORTE_INVALIDA: Definición de reporte inválida: reportes[0].permiso: plat.reporte.ventas no está declarado en los permisos del manifiesto',
    ]);
    expect(s.logs).toEqual([]);
  });
});

describeConDb('CLI manifiesto:aplicar con el manifiesto REST real (spec SP-03, PostgreSQL 16)', () => {
  const EVENTOS_REST = [
    'rest.inventario.movimiento_registrado@1',
    'rest.pago.registrado@1',
    'rest.pedido.anulado@1',
    'rest.pedido.estado_cambiado@1',
    'rest.pedido.registrado@1',
  ];
  const RUTA_REST = fileURLToPath(new URL('../../../libs/plataforma/seguridad/manifiesto/rest.manifiesto.json', import.meta.url));
  let base: BaseTemporal;
  let dataSource: DataSource;

  const aplicarRest = async () => {
    const logs: string[] = [];
    const errores: string[] = [];
    const codigo = await aplicarManifiestoCli([RUTA_REST], { DATABASE_URL: base.url }, { log: (mensaje) => logs.push(mensaje), error: (mensaje) => errores.push(mensaje) });
    return { codigo, errores, resultado: JSON.parse(logs[0] ?? 'null') };
  };
  const catalogoRest = async () =>
    (
      await dataSource.query(
        `SELECT (SELECT count(*)::int FROM seg.permiso WHERE producto_codigo = 'REST') AS permisos,
                (SELECT count(*)::int FROM seg.rol WHERE producto_codigo = 'REST' AND tenant_id IS NULL) AS roles,
                (SELECT count(*)::int FROM seg.opcion o JOIN seg.modulo m ON m.id = o.modulo_id WHERE m.producto_codigo = 'REST') AS opciones,
                (SELECT array_agg(version ORDER BY id) FROM seg.manifiesto_aplicado WHERE producto_codigo = 'REST') AS versiones`,
      )
    )[0];

  beforeAll(async () => {
    base = await crearBaseTemporal();
    dataSource = await new DataSource({ type: 'postgres', url: base.url }).initialize();
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await base?.borrar();
  });

  it('TR-CA-023: la primera corrida carga el catálogo y la segunda sale con 0 sin escribir', async () => {
    const primera = await aplicarRest();
    expect(primera).toMatchObject({ codigo: 0, errores: [], resultado: { producto: 'REST', version: '1.5.0', yaAplicado: false, eventos: { nuevas: EVENTOS_REST, sin_cambio: 0 } } });
    const catalogo = await catalogoRest();
    expect(catalogo).toEqual({ permisos: 104, roles: 7, opciones: 17, versiones: ['1.5.0'] });

    const segunda = await aplicarRest();
    expect(segunda).toMatchObject({ codigo: 0, errores: [], resultado: { yaAplicado: true, total: 0, eventos: { nuevas: [], sin_cambio: EVENTOS_REST.length } } });
    expect(await catalogoRest()).toEqual(catalogo);
  });
});
