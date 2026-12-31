import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { subir } from '../migrar.mjs';

// Concurrencia de 03g_contrato_rest_numeracion (spec SP-13, TR-RNF-103): lo que una prueba SQL de una sola conexión no ve.
const TIMEOUT_MS = 60_000;
const ESPERA_ENTRE_CONSULTAS_MS = 50;
const EMISORES = 50;
const TENANT = '13100000-0000-0000-0000-00000000000a';
const EMPRESA = '13100000-0000-0000-0000-0000000000ea';
const USUARIO = '13100000-0000-0000-0000-000000000901';
const CENTRAL = '13100000-0000-0000-0000-0000000000a1';
const CAYMA = '13100000-0000-0000-0000-0000000000a2';

// Crea una base temporal: solo con TEST_DATABASE_URL (CI), nunca contra la DATABASE_URL de .env.
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? '';
const describeConDb = ADMIN_URL ? describe : describe.skip;
const nombreDb = `numeracion_test_${randomBytes(4).toString('hex')}`;
const dirDb = new URL('../../../db/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const conClienteAdmin = async (tarea) => {
  const cliente = new pg.Client({ connectionString: ADMIN_URL });
  await cliente.connect();
  try {
    return await tarea(cliente);
  } finally {
    await cliente.end();
  }
};
const administrar = (sql) => conClienteAdmin((cliente) => cliente.query(sql));

// pool.end() vuelve antes de que el servidor cierre las 50 conexiones; borrar la base con FORCE las cortaría con un error.
const esperarSinConexiones = () =>
  conClienteAdmin(async (cliente) => {
    const abiertas = async () => (await cliente.query('SELECT 1 FROM pg_stat_activity WHERE datname = $1', [nombreDb])).rowCount;
    while ((await abiertas()) > 0) await new Promise((seguir) => setTimeout(seguir, ESPERA_ENTRE_CONSULTAS_MS));
  });

describeConDb('contrato_rest: numeración simultánea', () => {
  let pool;

  /** Una transacción de sazonpos_app con el tenant fijado, como la del backend del restaurante. */
  const enTransaccion = async (sql, parametros, { revertir = false } = {}) => {
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('SET LOCAL ROLE sazonpos_app');
      await cliente.query(`SELECT set_config('app.tenant_id', $1, true)`, [TENANT]);
      const { rows } = await cliente.query(sql, parametros);
      await cliente.query(revertir ? 'ROLLBACK' : 'COMMIT');
      return rows;
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  };
  const numerar = async (opciones) => {
    const [emitido] = await enTransaccion('SELECT numero FROM contrato_rest.siguiente_numero_sucursal($1, $2)', [CENTRAL, 'ORDEN_COMPRA'], opciones);
    return Number(emitido.numero);
  };

  beforeAll(async () => {
    await administrar(`CREATE DATABASE ${nombreDb}`);
    const url = new URL(ADMIN_URL);
    url.pathname = `/${nombreDb}`;
    await subir({ url: url.toString(), dir: dirDb });
    pool = new pg.Pool({ connectionString: url.toString(), max: EMISORES });
    await pool.query(`
      INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${TENANT}', 'numeracion', 'Numeración', 'ACTIVO', 1);
      INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version)
        VALUES (gen_random_uuid(), '${TENANT}', 'REST', 'PRO', 'ACTIVA', 1);
      INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${EMPRESA}', '${TENANT}', '20100000136', 'Numeración SAC', 1);
      INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, es_principal, version) VALUES
        ('${CENTRAL}', '${TENANT}', '${EMPRESA}', 'CENTRAL', 'Central', true, 1),
        ('${CAYMA}', '${TENANT}', '${EMPRESA}', 'CAYMA', 'Cayma', false, 1);
      INSERT INTO seg.usuario (id, email, nombre, tipo, estado)
        VALUES ('${USUARIO}', 'numeracion@gmail.com', 'Ana', 'INTERNO', 'ACTIVO');`);
  }, TIMEOUT_MS);

  afterAll(async () => {
    await pool?.end();
    await esperarSinConexiones();
    await administrar(`DROP DATABASE IF EXISTS ${nombreDb} WITH (FORCE)`);
  }, TIMEOUT_MS);

  test('altas simultáneas de dos sucursales no toman el mismo código ni duplican series', async () => {
    const altas = [CENTRAL, CAYMA, CENTRAL, CAYMA].map((sucursal) =>
      enTransaccion('SELECT contrato_rest.crear_series_sucursal($1, $2)', [sucursal, USUARIO]),
    );
    await Promise.all(altas);

    const { rows } = await pool.query('SELECT tipo, serie FROM seq.serie ORDER BY tipo, serie');
    expect(rows.map(({ tipo, serie }) => `${tipo} ${serie}`)).toEqual(['ORDEN_COMPRA C001', 'ORDEN_COMPRA C002', 'PEDIDO P001', 'PEDIDO P002']);
  });

  test('50 transacciones simultáneas obtienen números consecutivos; las revertidas no consumen el suyo', async () => {
    const emisiones = Array.from({ length: EMISORES }, async (_, indice) => {
      const revertir = indice % 5 === 0;
      const numero = await numerar({ revertir });
      return revertir ? null : numero;
    });
    const confirmados = (await Promise.all(emisiones)).filter((numero) => numero !== null).sort((uno, otro) => uno - otro);

    expect(confirmados).toEqual(Array.from({ length: confirmados.length }, (_, indice) => indice + 1));
    expect(await numerar()).toBe(confirmados.length + 1);
  });
});
