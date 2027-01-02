import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { bajar, subir } from '../migrar.mjs';

// Aplica, prueba, revierte y reaplica todo: con lint, build y otras suites creando bases en paralelo
// pasa de los 5 s por defecto, y al vencer afterAll borra la base con la migración en curso.
const TIMEOUT_MS = 60_000;

// Crea bases temporales: solo con TEST_DATABASE_URL (CI), nunca contra la DATABASE_URL de .env.
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? '';
const describeConDb = ADMIN_URL ? describe : describe.skip;
const ruta = (rel) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const rutaDb = (sub) => ruta(`../../../db/${sub}`);
const rutaSupabase = (sub) => ruta(`../../../supabase/${sub}`);

const nombreDb = `esquemas_test_${randomBytes(4).toString('hex')}`;
const urlDb = (() => {
  if (!ADMIN_URL) return '';
  const u = new URL(ADMIN_URL);
  u.pathname = `/${nombreDb}`;
  return u.toString();
})();

async function ejecutar(url, sql) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await c.query(sql);
  } finally {
    await c.end();
  }
}

// Los roles son del clúster: se crean solo si faltan y se borran solo los creados aquí.
const creados = [];
async function asegurarRol(nombre) {
  const { rowCount } = await ejecutar(ADMIN_URL, `SELECT 1 FROM pg_roles WHERE rolname = '${nombre}'`);
  if (rowCount === 0) {
    await ejecutar(ADMIN_URL, `CREATE ROLE ${nombre} NOLOGIN`);
    creados.push(nombre);
  }
}

beforeAll(async () => {
  if (!ADMIN_URL) return;
  await ejecutar(ADMIN_URL, `CREATE DATABASE ${nombreDb}`);
  await asegurarRol('anon');
  await asegurarRol('authenticated');
  await asegurarRol('supabase_auth_admin');
  // Como Supabase: lo que el dueño crea nace concedido a anon y authenticated.
  await ejecutar(
    urlDb,
    `ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated;
     ALTER DEFAULT PRIVILEGES GRANT ALL ON SCHEMAS TO anon, authenticated;`,
  );
}, TIMEOUT_MS);

afterAll(async () => {
  if (!ADMIN_URL) return;
  await ejecutar(ADMIN_URL, `DROP DATABASE IF EXISTS ${nombreDb} WITH (FORCE)`);
  // sync_lector no se borra: es del clúster, como anon, y es dueño de las funciones de otras bases temporales en paralelo.
  for (const rol of ['outbox_test_app', 'org_test_app', 'org_alta_test_app', 'org_alta_test_sin_permiso', 'org_consola_test_app', 'org_consola_test_sin_permiso', 'seg_test_app', 'cfg_test_app', 'seq_test_app', 'cat_test_app', 'sync_test_app', 'sync_test_sin_permiso', 'aud_test_app', 'aud_integridad_test_app', 'obs_test_app', 'obs_test_sin_permiso', 'idn_test_app', 'idn_cuota_test_app', 'idn_cuota_test_sin_permiso', 'per_test_app', 'arc_test_app', 'arc_test_sin_permiso', 'arc_fk_test_dueno', ...creados]) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  for (const rol of ['sec_test_app', 'sec_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  for (const rol of ['not_test_app', 'not_test_sin_permiso', 'not_plantillas_test_app', 'fe_test_app', 'fe_prueba_test_app', 'fe_comprobante_test_app', 'org_identidad_test_app']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  for (const rol of ['not_adjuntos_test_app', 'fe_entrega_test_app', 'fe_reintentos_test_app', 'fe_reintentos_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  for (const rol of ['fe_consulta_cdr_test_app', 'fe_consulta_cdr_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  await ejecutar(ADMIN_URL, 'DROP ROLE IF EXISTS rep_test_app');
  await ejecutar(ADMIN_URL, 'DROP ROLE IF EXISTS cms_test_app');
  for (const rol of ['edge_test_app', 'edge_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  await ejecutar(ADMIN_URL, 'DROP ROLE IF EXISTS seg_menu_test_app');
  for (const rol of ['aud_incidentes_test_app', 'aud_incidentes_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  for (const rol of ['aud_arco_test_app', 'aud_arco_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
  for (const rol of ['per_anonimizacion_test_app', 'aud_cancelacion_test_app', 'aud_cancelacion_test_sin_permiso']) await ejecutar(ADMIN_URL, `DROP ROLE IF EXISTS ${rol}`);
}, TIMEOUT_MS);

// Una sola base para todas: los roles anon/authenticated son del clúster y dos archivos de Jest
// en paralelo los crearían y borrarían a la vez.
const CASOS = [
  { migracion: '01a_org.sql', esquema: 'org', prueba: 'tests/01a_org.test.sql' },
  { migracion: '01a_org_alta.sql', esquema: 'org', prueba: 'tests/01a_org_alta.test.sql' },
  { migracion: '01a_org_consola.sql', esquema: 'org', prueba: 'tests/01a_org_consola.test.sql' },
  { migracion: '01b_seg.sql', esquema: 'seg', prueba: 'tests/01b_seg.test.sql' },
  { migracion: '01b_seg_autorizacion.sql', esquema: 'seg', prueba: 'tests/01b_seg_autorizacion.test.sql' },
  { migracion: '01b_seg_membresias.sql', esquema: 'seg', prueba: 'tests/01b_seg_membresias.test.sql' },
  { migracion: '01b_seg_soporte.sql', esquema: 'seg', prueba: 'tests/01b_seg_soporte.test.sql' },
  { migracion: '01b_seg_tipos_ingreso.sql', esquema: 'seg', prueba: 'tests/01b_seg_tipos_ingreso.test.sql' },
  { migracion: '01c_cfg.sql', esquema: 'cfg', prueba: 'tests/01c_cfg.test.sql' },
  { migracion: '01d_seq.sql', esquema: 'seq', prueba: 'tests/01d_seq.test.sql' },
  { migracion: '01e_sync_outbox.sql', esquema: 'sync', prueba: 'tests/01e_sync_outbox.test.sql' },
  { migracion: '01e_sync_relay.sql', esquema: 'sync', prueba: 'tests/01e_sync_relay.test.sql' },
  { migracion: '01e_sync_traza.sql', esquema: 'sync', prueba: 'tests/01e_sync_traza.test.sql' },
  { migracion: '01f_cat.sql', esquema: 'cat', prueba: 'tests/01f_cat.test.sql' },
  { migracion: '01f_cat_feriado.sql', esquema: 'cat', prueba: 'tests/01f_cat_feriado.test.sql' },
  { migracion: '01f_cat_importacion.sql', esquema: 'cat', prueba: 'tests/01f_cat_importacion.test.sql' },
  { migracion: '01f_cat_items_busqueda.sql', esquema: 'cat', prueba: 'tests/01f_cat_items_busqueda.test.sql' },
  { migracion: '01f_cat_tablas_fe.sql', esquema: 'cat', prueba: 'tests/01f_cat_tablas_fe.test.sql' },
  { migracion: '01g_aud.sql', esquema: 'aud', prueba: 'tests/01g_aud.test.sql' },
  { migracion: '01g_aud_integridad.sql', esquema: 'aud', prueba: 'tests/01g_aud_integridad.test.sql' },
  { migracion: '01h_obs_estado_outbox.sql', esquema: 'sync', prueba: 'tests/01h_obs_estado_outbox.test.sql' },
  { migracion: '01i_seg_vigencia_peru.sql', esquema: 'seg', prueba: 'tests/01i_seg_vigencia_peru.test.sql' },
  { migracion: '01j_idn.sql', esquema: 'idn', prueba: 'tests/01j_idn.test.sql' },
  { migracion: '01k_idn_cuota.sql', esquema: 'idn', prueba: 'tests/01k_idn_cuota.test.sql' },
  { migracion: '01l_per.sql', esquema: 'per', prueba: 'tests/01l_per.test.sql' },
  { migracion: '01l_per_busqueda.sql', esquema: 'per', prueba: 'tests/01l_per_busqueda.test.sql' },
  { migracion: '01l_per_contactos.sql', esquema: 'per', prueba: 'tests/01l_per_contactos.test.sql' },
  { migracion: '01l_per_fusion.sql', esquema: 'per', prueba: 'tests/01l_per_fusion.test.sql' },
  { migracion: '01m_arc.sql', esquema: 'arc', prueba: 'tests/01m_arc.test.sql' },
  { migracion: '01m_arc_analisis.sql', esquema: 'arc', prueba: 'tests/01m_arc_analisis.test.sql' },
  { migracion: '01m_arc_categoria_fk.sql', esquema: 'arc', prueba: 'tests/01m_arc_categoria_fk.test.sql' },
  { migracion: '01m_arc_versiones.sql', esquema: 'arc', prueba: 'tests/01m_arc_versiones.test.sql' },
  { migracion: '01n_sec.sql', esquema: 'sec', prueba: 'tests/01n_sec.test.sql' },
  { migracion: '01o_not.sql', esquema: 'ntf', prueba: 'tests/01o_not.test.sql' },
  { migracion: '01p_fe.sql', esquema: 'fe', prueba: 'tests/01p_fe.test.sql' },
  { migracion: '01q_not_plantillas.sql', esquema: 'ntf', prueba: 'tests/01q_not_plantillas.test.sql' },
  { migracion: '01r_fe_prueba.sql', esquema: 'fe', prueba: 'tests/01r_fe_prueba.test.sql' },
  { migracion: '01s_not_avisos_plataforma.sql', esquema: 'ntf', prueba: 'tests/01s_not_avisos_plataforma.test.sql' },
  { migracion: '01t_not_programacion.sql', esquema: 'ntf', prueba: 'tests/01t_not_programacion.test.sql' },
  { migracion: '01u_fe_comprobante.sql', esquema: 'fe', prueba: 'tests/01u_fe_comprobante.test.sql' },
  { migracion: '01v_fe_sunat_directo.sql', esquema: 'fe', prueba: 'tests/01v_fe_sunat_directo.test.sql' },
  { migracion: '01w_arc_carga_sistema.sql', esquema: 'arc', prueba: 'tests/01w_arc_carga_sistema.test.sql' },
  { migracion: '01x_fe_envio.sql', esquema: 'fe', prueba: 'tests/01x_fe_envio.test.sql' },
  { migracion: '01y_org_identidad_empresa.sql', esquema: 'org', prueba: 'tests/01y_org_identidad_empresa.test.sql' },
  { migracion: '01z_arc_categoria_cpe_pdf.sql', esquema: 'arc', prueba: 'tests/01z_arc_categoria_cpe_pdf.test.sql' },
  { migracion: '01z_fe_representacion.sql', esquema: 'fe', prueba: 'tests/01z_fe_representacion.test.sql' },
  { migracion: '02a_not_bajas.sql', esquema: 'ntf', prueba: 'tests/02a_not_bajas.test.sql' },
  { migracion: '02b_not_plantilla_personalizable.sql', esquema: 'ntf', prueba: 'tests/02b_not_plantilla_personalizable.test.sql' },
  { migracion: '02c_fe_notas.sql', esquema: 'fe', prueba: 'tests/02c_fe_notas.test.sql' },
  { migracion: '02d_not_adjuntos.sql', esquema: 'ntf', prueba: 'tests/02d_not_adjuntos.test.sql' },
  { migracion: '02e_fe_entrega.sql', esquema: 'fe', prueba: 'tests/02e_fe_entrega.test.sql' },
  { migracion: '02f_fe_reintentos.sql', esquema: 'fe', prueba: 'tests/02f_fe_reintentos.test.sql' },
  { migracion: '02g_not_aviso_envio_por_vencer.sql', esquema: 'ntf', prueba: 'tests/02g_not_aviso_envio_por_vencer.test.sql' },
  { migracion: '02h_fe_consulta_cdr.sql', esquema: 'fe', prueba: 'tests/02h_fe_consulta_cdr.test.sql' },
  { migracion: '02i_cfg_parametro_editable.sql', esquema: 'cfg', prueba: 'tests/02i_cfg_parametro_editable.test.sql' },
  { migracion: '02j_fe_resumen_baja.sql', esquema: 'fe', prueba: 'tests/02j_fe_resumen_baja.test.sql' },
  { migracion: '02k_not_aviso_resumen_baja.sql', esquema: 'ntf', prueba: 'tests/02k_not_aviso_resumen_baja.test.sql' },
  { migracion: '02l_rep.sql', esquema: 'rep', prueba: 'tests/02l_rep.test.sql' },
  { migracion: '02m_cms.sql', esquema: 'cms', prueba: 'tests/02m_cms.test.sql' },
  { migracion: '02n_seg_productos_sitio.sql', esquema: 'seg', prueba: 'tests/02n_seg_productos_sitio.test.sql' },
  { migracion: '02o_aud_incidentes.sql', esquema: 'aud', prueba: 'tests/02o_aud_incidentes.test.sql' },
  { migracion: '02p_fe_monitor.sql', esquema: 'fe', prueba: 'tests/02p_fe_monitor.test.sql' },
  { migracion: '02q_aud_arco.sql', esquema: 'aud', prueba: 'tests/02q_aud_arco.test.sql' },
  { migracion: '02r_fe_tipo_cambio.sql', esquema: 'fe', prueba: 'tests/02r_fe_tipo_cambio.test.sql' },
  { migracion: '02s_aud_arco_atencion.sql', esquema: 'aud', prueba: 'tests/02s_aud_arco_atencion.test.sql' },
  { migracion: '02t_sync_esquemas.sql', esquema: 'sync', prueba: 'tests/02t_sync_esquemas.test.sql' },
  { migracion: '02u_cms_paginas.sql', esquema: 'cms', prueba: 'tests/02u_cms_paginas.test.sql' },
  { migracion: '02v_cms_marco_sitio.sql', esquema: 'cms', prueba: 'tests/02v_cms_marco_sitio.test.sql' },
  { migracion: '02w_per_anonimizacion.sql', esquema: 'per', prueba: 'tests/02w_per_anonimizacion.test.sql' },
  { migracion: '02x_aud_arco_cancelacion.sql', esquema: 'aud', prueba: 'tests/02x_aud_arco_cancelacion.test.sql' },
  { migracion: '02y_seg_menu_por_producto.sql', esquema: 'seg', prueba: 'tests/02y_seg_menu_por_producto.test.sql' },
  { migracion: '02z_contrato_rest.sql', esquema: 'contrato_rest', prueba: 'tests/02z_contrato_rest.test.sql' },
  { migracion: '03a_contrato_rest_organizacion.sql', esquema: 'contrato_rest', prueba: 'tests/03a_contrato_rest_organizacion.test.sql' },
  // Sin prueba propia: 03d_contrato_rest_retiro_roles la retira.
  { migracion: '03b_contrato_rest_roles.sql', esquema: 'contrato_rest' },
  { migracion: '03c_contrato_rest_accesos.sql', esquema: 'contrato_rest', prueba: 'tests/03c_contrato_rest_accesos.test.sql' },
  { migracion: '03d_contrato_rest_retiro_roles.sql', esquema: 'contrato_rest' },
  { migracion: '03e_contrato_rest_usuarios.sql', esquema: 'contrato_rest', prueba: 'tests/03e_contrato_rest_usuarios.test.sql' },
  { migracion: '03f_seq_series_internas.sql', esquema: 'seq', prueba: 'tests/03f_seq_series_internas.test.sql' },
  { migracion: '03g_contrato_rest_numeracion.sql', esquema: 'contrato_rest', prueba: 'tests/03g_contrato_rest_numeracion.test.sql' },
  { migracion: '03h_cat_tasa_igv_2027.sql', esquema: 'cat' },
  { migracion: '03i_fe_leyendas.sql', esquema: 'fe', prueba: 'tests/03i_fe_leyendas.test.sql' },
  { migracion: '03j_edge.sql', esquema: 'edge', prueba: 'tests/03j_edge.test.sql' },
];

// Privilegios en la base de los dos roles de 02z_contrato_rest (spec SP-04): esquemas, tablas, columnas, secuencias y funciones.
const privilegiosContratoRest = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT count(*)::int AS total
         FROM pg_shdepend d JOIN pg_roles r ON r.oid = d.refobjid
        WHERE d.refclassid = 'pg_authid'::regclass AND r.rolname IN ('contrato_rest_dueno', 'sazonpos_app')
          AND d.dbid = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    )
  ).rows[0].total;

// Todo lo que alcanza sazonpos_app, leído del catálogo y no de una lista de esquemas: una migración futura que conceda de más
// a PUBLIC o al rol cambia este resultado. has_*_privilege cuenta también lo heredado y lo de PUBLIC.
const ALCANCE_SAZONPOS = {
  atributos: [
    { rol: 'contrato_rest_dueno', login: false, bypassrls: false, superusuario: false, crea_roles: false },
    { rol: 'sazonpos_app', login: false, bypassrls: false, superusuario: false, crea_roles: false },
  ],
  miembro_de: [],
  esquemas: ['contrato_rest', 'public'],
  esquemas_donde_crea: [],
  relaciones: [],
  funciones: [
    'contrato_rest.accesos_usuario',
    'contrato_rest.cajas_sucursal',
    'contrato_rest.catalogo_items',
    'contrato_rest.contexto_sucursal',
    'contrato_rest.crear_series_sucursal',
    'contrato_rest.parametro',
    'contrato_rest.permisos_efectivos',
    'contrato_rest.publicar_evento',
    'contrato_rest.registrar_acceso_denegado',
    'contrato_rest.registrar_auditoria',
    'contrato_rest.siguiente_numero',
    'contrato_rest.siguiente_numero_sucursal',
    'contrato_rest.sucursales_accesibles',
    'contrato_rest.tasa_igv',
    'contrato_rest.usuarios_sucursal',
    'contrato_rest.versiones',
  ],
  data_api: [],
};
// Las dos que agrega 03a_contrato_rest_organizacion (spec SP-06).
const FUNCIONES_ORGANIZACION = ['contrato_rest.cajas_sucursal', 'contrato_rest.contexto_sucursal'];
// La que agrega 03b_contrato_rest_roles (spec SP-07) y retira 03d_contrato_rest_retiro_roles (spec SP-11).
const FUNCION_ROLES = 'contrato_rest.roles_usuario';
// La que agrega 03c_contrato_rest_accesos (spec SP-09).
const FUNCION_ACCESOS = 'contrato_rest.accesos_usuario';
// La que agrega 03e_contrato_rest_usuarios (spec SP-12b).
const FUNCION_USUARIOS = 'contrato_rest.usuarios_sucursal';
// Las tres que agrega 03g_contrato_rest_numeracion (spec SP-13).
const FUNCIONES_NUMERACION = ['contrato_rest.crear_series_sucursal', 'contrato_rest.siguiente_numero_sucursal', 'contrato_rest.tasa_igv'];
const FUNCIONES_ANTES_DE_NUMERACION = ALCANCE_SAZONPOS.funciones.filter((funcion) => !FUNCIONES_NUMERACION.includes(funcion));
const FUNCIONES_ANTES_DE_USUARIOS = FUNCIONES_ANTES_DE_NUMERACION.filter((funcion) => funcion !== FUNCION_USUARIOS);
const FUNCIONES_ANTES_DEL_RETIRO = [...FUNCIONES_ANTES_DE_USUARIOS, FUNCION_ROLES].sort();
/** El alcance anterior a 03d, sin las funciones retiradas. */
const alcanceSazonposSin = (...retiradas) => ({
  ...ALCANCE_SAZONPOS,
  funciones: FUNCIONES_ANTES_DEL_RETIRO.filter((funcion) => !retiradas.includes(funcion)),
});
// Lo que 03g concede al dueño del contrato sobre las tablas que ya existían.
const privilegiosDeNumeracion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT has_table_privilege('contrato_rest_dueno', 'seq.serie', 'INSERT') AS crea_series,
              has_schema_privilege('contrato_rest_dueno', 'fe', 'USAGE') AS usa_fe,
              ARRAY(SELECT attname::text FROM pg_attribute
                     WHERE attrelid = 'fe.emisor'::regclass AND attnum > 0 AND NOT attisdropped
                       AND has_column_privilege('contrato_rest_dueno', attrelid, attnum, 'SELECT')
                     ORDER BY 1) AS columnas_emisor`,
    )
  ).rows[0];

// La restricción y el índice que agrega 03f_seq_series_internas, con los tipos que admite la serie.
const seriesInternas = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_serie_interna_ambito') AS ambito,
              to_regclass('seq.ux_serie_interna_sucursal') IS NOT NULL AS indice,
              (SELECT pg_get_constraintdef(oid) LIKE '%PEDIDO%' FROM pg_constraint WHERE conname = 'serie_tipo_check') AS tipos`,
    )
  ).rows[0];

const itemsTasaIgv = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT i.codigo FROM cat.catalogo_item i JOIN cat.catalogo c ON c.id = i.catalogo_id WHERE c.codigo = 'TASA_IGV' ORDER BY i.orden`,
    )
  ).rows.map(({ codigo }) => codigo);

const lectorUsaContratoRest = async () =>
  (await ejecutar(urlDb, `SELECT has_schema_privilege('org_lector', 'contrato_rest', 'USAGE, CREATE') AS usa`)).rows[0].usa;
const alcanceSazonpos = async () =>
  (
    await ejecutar(
      urlDb,
      `WITH esquema AS (
         SELECT oid, nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema'
       ), relacion AS (
         SELECT e.nspname || '.' || c.relname AS nombre, c.oid, c.relkind FROM pg_class c JOIN esquema e ON e.oid = c.relnamespace
          WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
       )
       SELECT (SELECT json_agg(json_build_object('rol', rolname, 'login', rolcanlogin, 'bypassrls', rolbypassrls,
                                                 'superusuario', rolsuper, 'crea_roles', rolcreaterole) ORDER BY rolname)
                 FROM pg_roles WHERE rolname IN ('contrato_rest_dueno', 'sazonpos_app')) AS atributos,
              ARRAY(SELECT roleid::regrole::text FROM pg_auth_members WHERE member = 'sazonpos_app'::regrole) AS miembro_de,
              ARRAY(SELECT nspname::text FROM esquema WHERE has_schema_privilege('sazonpos_app', oid, 'USAGE') ORDER BY 1) AS esquemas,
              ARRAY(SELECT nspname::text FROM esquema WHERE has_schema_privilege('sazonpos_app', oid, 'CREATE') ORDER BY 1)
                AS esquemas_donde_crea,
              ARRAY(SELECT nombre FROM relacion
                     WHERE CASE relkind
                             WHEN 'S' THEN has_sequence_privilege('sazonpos_app', oid, 'USAGE, SELECT, UPDATE')
                             ELSE has_table_privilege('sazonpos_app', oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                                  OR has_any_column_privilege('sazonpos_app', oid, 'SELECT, INSERT, UPDATE, REFERENCES')
                           END
                     ORDER BY 1) AS relaciones,
              ARRAY(SELECT e.nspname || '.' || p.proname FROM pg_proc p JOIN esquema e ON e.oid = p.pronamespace
                     WHERE has_schema_privilege('sazonpos_app', e.oid, 'USAGE') AND has_function_privilege('sazonpos_app', p.oid, 'EXECUTE')
                     ORDER BY 1) AS funciones,
              ARRAY(SELECT rol || ':' || p.proname FROM unnest(ARRAY['anon', 'authenticated']) rol
                      JOIN pg_proc p ON p.pronamespace = 'contrato_rest'::regnamespace
                     WHERE has_function_privilege(rol, p.oid, 'EXECUTE') OR has_schema_privilege(rol, 'contrato_rest', 'USAGE')) AS data_api`,
    )
  ).rows[0];

// SET SESSION AUTHORIZATION y no SET ROLE: así SET ROLE se evalúa como si sazonpos_app fuera quien se conectó.
const SENTENCIAS_PROHIBIDAS_SAZONPOS = [
  'SELECT email FROM seg.usuario',
  'UPDATE seq.serie SET ultimo_numero = 0',
  'INSERT INTO sync.outbox DEFAULT VALUES',
  'SELECT contrato_rest.tenant_actual()',
  'SET ROLE contrato_rest_dueno',
];
const errorComoSazonpos = (sentencia) =>
  ejecutar(urlDb, `SET SESSION AUTHORIZATION sazonpos_app; ${sentencia}`).then(
    () => null,
    (error) => error.code,
  );

// Columnas que devuelve seg.menu_usuario; 02y_seg_menu_por_producto (spec SP-03) agrega producto_codigo.
const COLUMNAS_MENU = ['opcion_id', 'padre_id', 'codigo', 'nombre', 'ruta', 'icono', 'orden'];
const columnasDelMenu = async () =>
  (await ejecutar(urlDb, 'SELECT * FROM seg.menu_usuario(NULL, NULL, NULL)')).fields.map((columna) => columna.name);

// Tabla y plantilla base de 02x_aud_arco_cancelacion (spec 68).
const OBJETOS_CANCELACION_ARCO = ['ARCO_CANCELACION_EJECUTADA', 'cancelacion_arco'];
const objetosCancelacionArco = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tablename::text AS o FROM pg_tables WHERE schemaname = 'aud' AND tablename = 'cancelacion_arco'
       UNION ALL SELECT codigo::text FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo = 'ARCO_CANCELACION_EJECUTADA'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Con un resultado de cancelación el inverso de 02x_aud_arco_cancelacion se niega; la transacción se revierte.
async function inversoCancelacionConResultado() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '68000000-0000-0000-0000-0000000000ff';
    const solicitudId = '68000000-0000-0000-0000-0000000000fe';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                       titular_nombre, documento_archivo_id, estado, recibida_en, plazo_dias_habiles, vence_en, alerta_50_en, alerta_80_en)
       VALUES ('${solicitudId}', '${tenantId}', 'ARCO-2026-00001', 'CANCELACION', 'Solicitud de prueba', 'PRESENCIAL', 'DNI', '45678912',
               'Juana Quispe', gen_random_uuid(), 'EN_EJECUCION', '2026-10-12', 10, '2026-10-24', '2026-10-17', '2026-10-21');
       INSERT INTO aud.cancelacion_arco (solicitud_id, ejecutor, tenant_id, resultado, intentos) VALUES ('${solicitudId}', 'PER', '${tenantId}', 'ERROR', 1)`,
    );
    return await c.query(await readFile(rutaDb('rollback/02x_aud_arco_cancelacion.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Columna y CHECK de 02w_per_anonimizacion (spec 68).
const OBJETOS_ANONIMIZACION = ['anonimizada_en', 'ck_consentimiento_canal_revocacion', 'ck_persona_anonimizada_inactiva'];
const objetosAnonimizacion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name::text AS o FROM information_schema.columns WHERE table_schema = 'per' AND table_name = 'persona' AND column_name = 'anonimizada_en'
       UNION ALL SELECT conname::text FROM pg_constraint
        WHERE conname IN ('ck_persona_anonimizada_inactiva', 'ck_consentimiento_canal_revocacion')`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Con una persona anonimizada el inverso de 02w_per_anonimizacion se niega; la transacción se revierte.
async function inversoAnonimizacionConPersona() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '68000000-0000-0000-0000-0000000000fd';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno, activo, anonimizada_en)
       VALUES (gen_random_uuid(), '${tenantId}', 'NATURAL', 'DNI', 'X00000000001', 'ANONIMIZADO', 'ANONIMIZADO', false, now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/02w_per_anonimizacion.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// La columna que agrega 02v_cms_marco_sitio (spec 84d).
const marcoEnSitio = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'cms' AND table_name = 'sitio' AND column_name = 'marco') AS columna`,
    )
  ).rows[0].columna;

// Tablas, políticas de borrado y categoría de ARC de 02u_cms_paginas (spec 84).
const OBJETOS_PAGINAS = ['CMS_IMAGEN', 'pagina', 'pagina_delete', 'version_pagina', 'version_pagina_delete'];
const objetosPaginas = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tablename::text AS o FROM pg_tables WHERE schemaname = 'cms' AND tablename IN ('pagina', 'version_pagina')
       UNION ALL SELECT policyname::text FROM pg_policies WHERE schemaname = 'cms' AND cmd = 'DELETE'
       UNION ALL SELECT codigo::text FROM arc.categoria WHERE codigo = 'CMS_IMAGEN'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Con un archivo CMS_IMAGEN el inverso de 02u_cms_paginas se niega; la transacción se revierte.
async function inversoPaginasConImagen() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '84000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO arc.archivo (id, tenant_id, categoria, entidad_tipo, entidad_id, nombre_original, estado, creado_por)
       VALUES (gen_random_uuid(), '${tenantId}', 'CMS_IMAGEN', 'CMS_PAGINA', gen_random_uuid()::text, 'portada.webp', 'PENDIENTE_CARGA', gen_random_uuid())`,
    );
    return await c.query(await readFile(rutaDb('rollback/02u_cms_paginas.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Tablas, función y trigger de 02t_sync_esquemas (spec 72).
const OBJETOS_ESQUEMAS_EVENTO = ['esquema_evento', 'esquema_evento_inmutable', 'proteger_esquema_evento', 'suscripcion_evento'];
const objetosEsquemasEvento = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tablename::text AS o FROM pg_tables WHERE schemaname = 'sync' AND tablename IN ('esquema_evento', 'suscripcion_evento')
       UNION ALL SELECT p.proname::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'sync' AND p.proname = 'proteger_esquema_evento'
       UNION ALL SELECT tgname::text FROM pg_trigger WHERE tgname = 'esquema_evento_inmutable'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Tablas, función, plantillas base y categoría de ARC de 02q_aud_arco (spec 64).
const OBJETOS_ARCO = ['ARCO_CONSTANCIA', 'ARCO_POR_VENCER', 'DOCUMENTO_IDENTIDAD', 'alerta_arco', 'arco_por_alertar', 'contador_arco', 'solicitud_arco'];
const objetosArco = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tablename::text AS o FROM pg_tables WHERE schemaname = 'aud' AND tablename IN ('solicitud_arco', 'alerta_arco', 'contador_arco')
       UNION ALL SELECT p.proname::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'aud' AND p.proname = 'arco_por_alertar'
       UNION ALL SELECT codigo::text FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo IN ('ARCO_CONSTANCIA', 'ARCO_POR_VENCER')
       UNION ALL SELECT codigo::text FROM arc.categoria WHERE codigo = 'DOCUMENTO_IDENTIDAD'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Columnas, tabla de aportes, política de borrado, plantillas base y categoría de ARC de 02s_aud_arco_atencion (spec 65).
const OBJETOS_ATENCION_ARCO = [
  'ARCO_IMPROCEDENTE',
  'ARCO_PRORROGA',
  'ARCO_RESPUESTA',
  'COMPILADO_ARCO',
  'alerta_arco_delete',
  'aporte_arco',
  'atencion_iniciada_en',
  'compilado_archivo_id',
  'decidida_en',
  'decidida_por',
  'decision',
  'ejecutada_en',
  'fundamento',
  'prorroga_justificacion',
  'prorrogada',
  'prorrogada_en',
  'respondida_en',
  'vence_original_en',
];
const objetosAtencionArco = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name::text AS o FROM information_schema.columns
        WHERE table_schema = 'aud' AND table_name = 'solicitud_arco'
          AND column_name IN ('atencion_iniciada_en', 'decision', 'fundamento', 'decidida_en', 'decidida_por', 'ejecutada_en', 'prorrogada',
                              'prorroga_justificacion', 'prorrogada_en', 'vence_original_en', 'respondida_en', 'compilado_archivo_id')
       UNION ALL SELECT tablename::text FROM pg_tables WHERE schemaname = 'aud' AND tablename = 'aporte_arco'
       UNION ALL SELECT policyname::text FROM pg_policies WHERE schemaname = 'aud' AND tablename = 'alerta_arco' AND policyname = 'alerta_arco_delete'
       UNION ALL SELECT codigo::text FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo IN ('ARCO_RESPUESTA', 'ARCO_IMPROCEDENTE', 'ARCO_PRORROGA')
       UNION ALL SELECT codigo::text FROM arc.categoria WHERE codigo = 'COMPILADO_ARCO'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Columna y CHECK que agrega 02r_fe_tipo_cambio (spec 119).
const OBJETOS_TIPO_CAMBIO = ['ck_comprobante_tipo_cambio_moneda', 'ck_comprobante_tipo_cambio_positivo', 'tipo_cambio'];
const objetosTipoCambio = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name::text AS o FROM information_schema.columns WHERE table_schema = 'fe' AND table_name = 'comprobante' AND column_name = 'tipo_cambio'
       UNION ALL SELECT conname::text FROM pg_constraint WHERE conrelid = 'fe.comprobante'::regclass AND conname LIKE 'ck_comprobante_tipo_cambio%'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Columna y CHECK que agrega 03i_fe_leyendas (spec SP-16).
const OBJETOS_LEYENDAS = ['ck_comprobante_leyendas', 'leyendas'];
const objetosLeyendas = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name::text AS o FROM information_schema.columns WHERE table_schema = 'fe' AND table_name = 'comprobante' AND column_name = 'leyendas'
       UNION ALL SELECT conname::text FROM pg_constraint WHERE conrelid = 'fe.comprobante'::regclass AND conname = 'ck_comprobante_leyendas'`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Con una solicitud registrada el inverso de 02q_aud_arco se niega; con una decidida, el de 02s_aud_arco_atencion.
// La transacción se revierte.
async function inversoArcoConSolicitud({ inverso = 'rollback/02q_aud_arco.sql', decidida = false } = {}) {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '64000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                       titular_nombre, documento_archivo_id, estado, recibida_en, plazo_dias_habiles, vence_en, alerta_50_en, alerta_80_en)
       VALUES (gen_random_uuid(), '${tenantId}', 'ARCO-2026-00001', 'ACCESO', 'Solicitud de prueba', 'PRESENCIAL', 'DNI', '45678912',
               'Juana Quispe', gen_random_uuid(), 'REGISTRADA', '2026-10-12', 20, '2026-11-07', '2026-10-24', '2026-11-02')`,
    );
    if (decidida) {
      await c.query(
        `UPDATE aud.solicitud_arco SET estado = 'EN_ATENCION', decision = 'PROCEDE', fundamento = 'Se verificó la identidad del titular.' WHERE tenant_id = '${tenantId}'`,
      );
    }
    return await c.query(await readFile(rutaDb(inverso), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con un comprobante en USD con tipo de cambio el inverso de 02r_fe_tipo_cambio se niega; la transacción se revierte.
async function inversoTipoCambioConComprobante() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      `INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('11900000-0000-0000-0000-0000000000fa', 'fe-tc-inverso', 'FE TC inverso', 'ACTIVO', 1);
       INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version)
       VALUES ('11900000-0000-0000-0000-0000000000fb', '11900000-0000-0000-0000-0000000000fa', '20601234561', 'FE TC inverso SAC', 1);
       INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('11900000-0000-0000-0000-0000000000fc', '11900000-0000-0000-0000-0000000000fa', '11900000-0000-0000-0000-0000000000fb', 'PRI', 'Principal', '0000', true, 1);
       INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('11900000-0000-0000-0000-0000000000fd', '11900000-0000-0000-0000-0000000000fa', '11900000-0000-0000-0000-0000000000fb', 'SIMULADO', gen_random_uuid(), 'VERIFICADO');
       INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, tipo_cambio,
                                   forma_pago, adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv,
                                   total_gravado, total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES (gen_random_uuid(), '11900000-0000-0000-0000-0000000000fa', '11900000-0000-0000-0000-0000000000fb', '11900000-0000-0000-0000-0000000000fc',
               '11900000-0000-0000-0000-0000000000fd', '01', 'F001', 1, '2026-11-20', 'USD', 3.750, 'CONTADO', 'RUC', '20512345671', 'CLIENTE SAC',
               'GENERAL', 0.18, 100, 0, 0, 18, 118, 'ACEPTADO', gen_random_uuid(), repeat('c', 64))`,
    );
    return await c.query(await readFile(rutaDb('rollback/02r_fe_tipo_cambio.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una boleta con leyenda el inverso de 03i_fe_leyendas se niega; la transacción se revierte.
async function inversoLeyendasConComprobante() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      `INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('16000000-0000-0000-0000-0000000000fa', 'fe-leyendas-inv', 'FE leyendas inverso', 'ACTIVO', 1);
       INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version)
       VALUES ('16000000-0000-0000-0000-0000000000fb', '16000000-0000-0000-0000-0000000000fa', '20601234561', 'FE leyendas inverso SAC', 1);
       INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('16000000-0000-0000-0000-0000000000fc', '16000000-0000-0000-0000-0000000000fa', '16000000-0000-0000-0000-0000000000fb', 'PRI', 'Principal', '0000', true, 1);
       INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('16000000-0000-0000-0000-0000000000fd', '16000000-0000-0000-0000-0000000000fa', '16000000-0000-0000-0000-0000000000fb', 'SIMULADO', gen_random_uuid(), 'VERIFICADO');
       INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, leyendas,
                                   forma_pago, adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv,
                                   total_gravado, total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES (gen_random_uuid(), '16000000-0000-0000-0000-0000000000fa', '16000000-0000-0000-0000-0000000000fb', '16000000-0000-0000-0000-0000000000fc',
               '16000000-0000-0000-0000-0000000000fd', '03', 'B001', 1, '2026-12-31', 'PEN', '{2002}', 'CONTADO', 'RUC', '20512345671', 'CLIENTE SAC',
               'GENERAL', 0.18, 0, 50, 0, 0, 50, 'ACEPTADO', gen_random_uuid(), repeat('c', 64))`,
    );
    return await c.query(await readFile(rutaDb('rollback/03i_fe_leyendas.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Índices del monitor que agrega 02p_fe_monitor (spec 57).
const INDICES_MONITOR = ['ix_comprobante_monitor', 'ix_comprobante_monitor_sucursal'];
const indicesMonitor = async () =>
  (await ejecutar(urlDb, `SELECT indexname::text AS i FROM pg_indexes WHERE schemaname = 'fe' AND indexname LIKE 'ix_comprobante_monitor%' ORDER BY 1`)).rows.map(
    (r) => r.i,
  );

// Tablas, funciones y plantillas base de 02o_aud_incidentes (spec 63).
const OBJETOS_INCIDENTES = [
  'INCIDENTE_POR_VENCER',
  'INCIDENTE_REGISTRADO',
  'alerta_incidente',
  'contador_incidente',
  'incidente',
  'incidente_tenant',
  'incidentes_por_alertar',
  'vencimiento_notificacion',
];
const objetosIncidentes = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tablename::text AS o FROM pg_tables WHERE schemaname = 'aud' AND tablename IN ('incidente', 'incidente_tenant', 'alerta_incidente', 'contador_incidente')
       UNION ALL SELECT p.proname::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'aud' AND p.proname IN ('incidentes_por_alertar', 'vencimiento_notificacion')
       UNION ALL SELECT codigo::text FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo IN ('INCIDENTE_REGISTRADO', 'INCIDENTE_POR_VENCER')`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Con un incidente registrado el inverso de 02o_aud_incidentes se niega; la transacción se revierte.
async function inversoIncidentesConIncidente() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '63000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO aud.incidente (id, tenant_id, codigo, origen, descripcion, estado, fecha_conocimiento)
       VALUES (gen_random_uuid(), '${tenantId}', 'INC-2026-0001', 'MANUAL', 'Incidente de prueba', 'ABIERTO', now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/02o_aud_incidentes.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Productos que siembra 02n_seg_productos_sitio (spec 83b).
const productosSitio = async () =>
  (await ejecutar(urlDb, `SELECT codigo || '=' || nombre AS p FROM seg.producto WHERE codigo IN ('REST', 'PSI') ORDER BY codigo`)).rows.map((r) => r.p);

// Esquema, tablas, funciones y categorías de ARC de 02m_cms (spec 83).
const OBJETOS_CMS = ['CMS_FAVICON', 'CMS_LOGO', 'cms', 'dominio', 'dominios_por_verificar', 'sitio', 'sitio_por_host', 'subdominio_ocupado'];
const objetosCms = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT nspname::text AS o FROM pg_namespace WHERE nspname = 'cms'
       UNION ALL SELECT tablename::text FROM pg_tables WHERE schemaname = 'cms'
       UNION ALL SELECT p.proname::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'cms'
       UNION ALL SELECT codigo::text FROM arc.categoria WHERE codigo IN ('CMS_LOGO', 'CMS_FAVICON')`,
    )
  ).rows
    .map((r) => r.o)
    .sort();

// Con un archivo CMS_LOGO el inverso de 02m_cms se niega; la transacción se revierte.
async function inversoCmsConLogo() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '83000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO arc.archivo (id, tenant_id, categoria, entidad_tipo, entidad_id, nombre_original, estado, creado_por)
       VALUES (gen_random_uuid(), '${tenantId}', 'CMS_LOGO', 'CMS_SITIO', gen_random_uuid()::text, 'logo.svg', 'PENDIENTE_CARGA', gen_random_uuid())`,
    );
    return await c.query(await readFile(rutaDb('rollback/02m_cms.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Esquemas, tabla y vista de 02l_rep (spec 80).
const OBJETOS_REP = ['comprobantes_emitidos', 'definicion', 'rep', 'rep_plat'];
const objetosRep = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT nspname::text AS o FROM pg_namespace WHERE nspname IN ('rep', 'rep_plat')
       UNION ALL SELECT c.relname::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE (n.nspname, c.relname) IN (('rep', 'definicion'), ('rep_plat', 'comprobantes_emitidos'))
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// La columna que agrega 02i_cfg_parametro_editable y si cfg.valor la lee (spec 61).
const editableEnParametros = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'cfg' AND table_name = 'parametro_def' AND column_name = 'editable') AS columna,
              (SELECT p.prosrc LIKE '%d.editable%' FROM pg_proc p
                WHERE p.pronamespace = 'cfg'::regnamespace AND p.proname = 'valor') AS funcion`,
    )
  ).rows[0];
// Sin CR: en Windows los .sql ya versionados salen con CRLF y los nuevos con LF.
const cuerpoDeValor = async () =>
  (
    await ejecutar(urlDb, `SELECT p.prosrc FROM pg_proc p WHERE p.pronamespace = 'cfg'::regnamespace AND p.proname = 'valor'`)
  ).rows[0].prosrc.replaceAll('\r', '');

// Definiciones de las tablas SUNAT de facturación electrónica que siembra 01f_cat_tablas_fe (6 en total).
const catalogosFacturacion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT codigo FROM cat.catalogo
        WHERE codigo IN ('TRIBUTO', 'TIPO_NOTA_CREDITO', 'TIPO_NOTA_DEBITO', 'TIPO_PRECIO', 'TIPO_OPERACION', 'LEYENDA')
        ORDER BY codigo`,
    )
  ).rows.map((r) => r.codigo);

const ITEM_TRIBUTO_PRUEBA = 'ca700000-0000-0000-0000-0000000d1000';

// Columnas, índices, función, política y número en el barrido que agrega 01m_arc_versiones (8 en total).
const objetosVersiones = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name || '.' || column_name AS o FROM information_schema.columns
        WHERE table_schema = 'arc' AND ((table_name = 'version_archivo' AND column_name = 'estado')
           OR (table_name = 'archivo' AND column_name IN ('motivo_rechazo_version', 'version_coincidente')))
       UNION ALL SELECT indexname FROM pg_indexes WHERE schemaname = 'arc' AND indexname IN ('ux_version_en_curso', 'ix_version_pendiente')
       UNION ALL SELECT 'arc.versiones_pendientes_vencidas'
        WHERE to_regprocedure('arc.versiones_pendientes_vencidas(timestamptz, integer)') IS NOT NULL
       UNION ALL SELECT policyname FROM pg_policies WHERE schemaname = 'arc' AND policyname = 'version_archivo_lector'
       UNION ALL SELECT 'barrido con numero'
        WHERE pg_get_function_result('arc.archivos_en_analisis_atascados(timestamptz, integer)'::regprocedure) LIKE '%numero%'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

const TENANT_RELLENO = '35000000-0000-0000-0000-0000000000aa';
const ESTADOS_ARCHIVO = ['PENDIENTE_CARGA', 'EN_ANALISIS', 'DISPONIBLE', 'CUARENTENA', 'RECHAZADO'];
const archivoRelleno = (indice) => `35000000-0000-0000-0000-00000000010${indice}`;

// Un archivo por estado con su versión 1 sin estado, como los deja el spec 33 antes de 01m_arc_versiones.
async function insertarArchivosDelSpec33() {
  const filas = ESTADOS_ARCHIVO.map((estado, indice) => {
    const analizado = estado === 'DISPONIBLE' || estado === 'CUARENTENA';
    return `SET app.tenant_id = '${TENANT_RELLENO}';
      INSERT INTO arc.archivo (id, tenant_id, categoria, entidad_tipo, entidad_id, nombre_original, estado, motivo_rechazo, version_vigente, creado_por)
      VALUES ('${archivoRelleno(indice)}', '${TENANT_RELLENO}', 'IMAGEN', 'PRODUCTO', 'P-${indice}', 'foto.png', '${estado}',
              ${estado === 'RECHAZADO' ? `'TIPO_NO_PERMITIDO'` : 'NULL'}, ${estado === 'DISPONIBLE' ? 1 : 'NULL'}, gen_random_uuid());
      INSERT INTO arc.version_archivo (archivo_id, numero, tenant_id, ruta_storage, mime_declarado, bytes_declarados, hash_sha256, subido_por)
      VALUES ('${archivoRelleno(indice)}', 1, '${TENANT_RELLENO}', 'relleno/${indice}/1', 'image/png', 64,
              ${analizado ? `repeat('${indice}', 64)` : 'NULL'}, gen_random_uuid());`;
  });
  await ejecutar(urlDb, filas.join('\n'));
}

const estadosRellenados = async () =>
  (
    await ejecutar(
      urlDb,
      `SET app.tenant_id = '${TENANT_RELLENO}';
       SELECT a.estado AS archivo, v.estado AS version FROM arc.archivo a JOIN arc.version_archivo v ON v.archivo_id = a.id ORDER BY a.id`,
    )
  ).at(-1).rows;

const borrarArchivosDelRelleno = () => ejecutar(urlDb, `SET app.tenant_id = '${TENANT_RELLENO}'; DELETE FROM arc.archivo;`);

// Con una versión numero > 1 el inverso de 01m_arc_versiones se niega; la transacción se revierte.
async function inversoVersionesConVersionNueva() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('app.tenant_id', '${TENANT_RELLENO}', true)`);
    await c.query(
      `INSERT INTO arc.version_archivo (archivo_id, numero, tenant_id, ruta_storage, mime_declarado, bytes_declarados, estado, subido_por)
       VALUES ('${archivoRelleno(2)}', 2, '${TENANT_RELLENO}', 'relleno/2/2', 'image/png', 64, 'PENDIENTE_CARGA', gen_random_uuid())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01m_arc_versiones.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con un secreto guardado el inverso de 01n_sec se niega (spec 41); la transacción se revierte.
async function inversoSecretosConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '41000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO sec.clave_tenant (tenant_id, clave_cifrada, iv, version_clave_maestra)
       VALUES ('${tenantId}', decode(repeat('ab', 48), 'hex'), decode(repeat('ab', 12), 'hex'), 1)`,
    );
    await c.query(
      `INSERT INTO sec.secreto (id, tenant_id, tipo, cifrado, iv, creado_por)
       VALUES (gen_random_uuid(), '${tenantId}', 'fe.clave_certificado', decode(repeat('ab', 17), 'hex'), decode(repeat('ab', 12), 'hex'), gen_random_uuid())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01n_sec.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una programación PROGRAMADA el inverso de 01t_not_programacion se niega (spec 45); la transacción se revierte.
async function inversoProgramacionesConVivas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '45000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.programacion (id, tenant_id, referencia_tipo, referencia_id, plantilla_codigo, destinatario, finalidad, enviar_en, estado)
       VALUES (gen_random_uuid(), '${tenantId}', 'cita', 'c-1', 'PRUEBA_CORREO', '{"correo":"prueba@ejemplo.pe"}', 'TRANSACCIONAL',
               now() + interval '1 day', 'PROGRAMADA')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01t_not_programacion.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una baja registrada el inverso de 02a_not_bajas se niega (spec 46); la transacción se revierte.
async function inversoBajasConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '46000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.baja (id, tenant_id, canal, alcance, destino_hash)
       VALUES (gen_random_uuid(), '${tenantId}', 'CORREO', 'CANAL', 'sha256:prueba')`,
    );
    return await c.query(await readFile(rutaDb('rollback/02a_not_bajas.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Tabla, función del trigger y plantilla base CPE_EMITIDO que agrega 02d_not_adjuntos (3 en total).
const objetosAdjuntos = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name::text AS o FROM information_schema.tables WHERE table_schema = 'ntf' AND table_name = 'mensaje_adjunto'
       UNION ALL SELECT proname::text FROM pg_proc WHERE proname = 'mensaje_adjunto_solo_insercion'
       UNION ALL SELECT codigo::text FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo = 'CPE_EMITIDO'`,
    )
  ).rows.map((r) => r.o);

const OBJETOS_ADJUNTOS = ['CPE_EMITIDO', 'mensaje_adjunto', 'mensaje_adjunto_solo_insercion'];
const PLANTILLA_CPE_EMITIDO = '59000000-0000-0000-0000-000000000001';
const TENANT_ADJUNTOS = '59000000-0000-0000-0000-0000000000ff';

// Ejecuta `preparar` en una transacción, corre el inverso de 02d_not_adjuntos y devuelve el SQLSTATE con que falla
// (o null); la transacción se revierte.
async function inversoAdjuntosCon(preparar) {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await preparar(c);
    return await c.query(await readFile(rutaDb('rollback/02d_not_adjuntos.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

async function personalizacionCpeEmitido(cliente) {
  await cliente.query(`SELECT set_config('app.tenant_id', '${TENANT_ADJUNTOS}', true)`);
  await cliente.query(
    `INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, version, asunto, cuerpo, plantilla_base_id)
     VALUES (gen_random_uuid(), '${TENANT_ADJUNTOS}', 'CPE_EMITIDO', 'Entrega de comprobante electrónico', 'CORREO', 1,
             'Tu comprobante', '<p>Comprobante</p>', '${PLANTILLA_CPE_EMITIDO}')`,
  );
}

async function mensajeConAdjunto(cliente) {
  const mensajeId = '59000000-0000-0000-0000-0000000000fe';
  await cliente.query(`SELECT set_config('app.tenant_id', '${TENANT_ADJUNTOS}', true)`);
  await cliente.query(
    `INSERT INTO ntf.mensaje (id, tenant_id, plantilla_id, canal, destino, destino_hash, finalidad, asunto, cuerpo, clave_idempotencia, estado)
     VALUES ('${mensajeId}', '${TENANT_ADJUNTOS}', '42000000-0000-0000-0000-000000000001', 'CORREO', 'prueba@ejemplo.pe',
             'sha256:prueba', 'TRANSACCIONAL', 'Prueba', '<p>Prueba</p>', gen_random_uuid(), 'ENCOLADO')`,
  );
  await cliente.query(
    `INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime)
     VALUES ('${mensajeId}', 1, '${TENANT_ADJUNTOS}', gen_random_uuid(), 'prueba.pdf', 'application/pdf')`,
  );
}

// La tabla y la función del trigger que agrega 02e_fe_entrega (2 en total).
const objetosEntrega = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name::text AS o FROM information_schema.tables WHERE table_schema = 'fe' AND table_name = 'entrega'
       UNION ALL SELECT proname::text FROM pg_proc WHERE proname = 'proteger_entrega'`,
    )
  ).rows.map((r) => r.o);

// Con una entrega registrada el inverso de 02e_fe_entrega se niega (spec 59); la transacción se revierte.
async function inversoEntregaConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '59000000-0000-0000-0000-0000000000ef';
    const empresaId = '59000000-0000-0000-0000-0000000000ee';
    const sucursalId = '59000000-0000-0000-0000-0000000000ed';
    const emisorId = '59000000-0000-0000-0000-0000000000ec';
    const comprobanteId = '59000000-0000-0000-0000-0000000000eb';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-entrega-inverso', 'FE entrega inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE entrega inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    await c.query(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ('${comprobanteId}', '${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}', '03', 'B001', 1, '2026-11-28', 'PEN', 'CONTADO',
               'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('c', 64))`,
    );
    await c.query(
      `INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml)
       VALUES (gen_random_uuid(), '${tenantId}', '${comprobanteId}', gen_random_uuid(), 'AUTOMATICA', 'sha256:prueba', true)`,
    );
    return await c.query(await readFile(rutaDb('rollback/02e_fe_entrega.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// La tabla, sus funciones y la función del trigger que agrega 02f_fe_reintentos (5 en total).
const OBJETOS_REINTENTOS = ['proteger_reintento_envio', 'reintento_envio', 'reintentos_conteo', 'reintentos_debidos', 'reintentos_por_alertar'];
const objetosReintentos = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name::text AS o FROM information_schema.tables WHERE table_schema = 'fe' AND table_name = 'reintento_envio'
       UNION ALL SELECT proname::text FROM pg_proc
        WHERE proname IN ('proteger_reintento_envio', 'reintentos_conteo', 'reintentos_debidos', 'reintentos_por_alertar')`,
    )
  ).rows.map((r) => r.o);

// Con un reintento PENDIENTE el inverso de 02f_fe_reintentos se niega (spec 56); la transacción se revierte.
async function inversoReintentosConPendiente() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '56000000-0000-0000-0000-0000000000ef';
    const empresaId = '56000000-0000-0000-0000-0000000000ee';
    const sucursalId = '56000000-0000-0000-0000-0000000000ed';
    const emisorId = '56000000-0000-0000-0000-0000000000ec';
    const comprobanteId = '56000000-0000-0000-0000-0000000000eb';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-reintentos-inverso', 'FE reintentos inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE reintentos inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    await c.query(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ('${comprobanteId}', '${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}', '03', 'B001', 1, '2026-11-28', 'PEN', 'CONTADO',
               'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('c', 64))`,
    );
    await c.query(
      `INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en)
       VALUES ('${comprobanteId}', '${tenantId}', 'PENDIENTE', 3, 'ERROR_TECNICO', now(), now() + interval '3 days')`,
    );
    return await c.query(await readFile(rutaDb('rollback/02f_fe_reintentos.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Las tablas, el trigger y la función que agrega 02j_fe_resumen_baja (spec 55).
const OBJETOS_RESUMEN_BAJA = [
  'comunicacion_baja',
  'emisores_con_resumen_pendiente',
  'ix_comprobante_resumen_pendiente',
  'proteger_envio_asincrono',
  'resumen_diario',
  'resumen_item',
  'solicitud_baja',
];
const objetosResumenBaja = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tablename::text AS o FROM pg_tables WHERE schemaname = 'fe'
          AND tablename IN ('resumen_diario', 'resumen_item', 'comunicacion_baja', 'solicitud_baja')
       UNION ALL SELECT proname::text FROM pg_proc WHERE proname IN ('emisores_con_resumen_pendiente', 'proteger_envio_asincrono')
       UNION ALL SELECT indexname::text FROM pg_indexes WHERE schemaname = 'fe' AND indexname = 'ix_comprobante_resumen_pendiente'`,
    )
  ).rows.map((r) => r.o);

// Con un comprobante ANULADO el inverso de 02j_fe_resumen_baja se niega; la transacción se revierte.
async function inversoResumenBajaConAnulado() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '55000000-0000-0000-0000-0000000000ef';
    const empresaId = '55000000-0000-0000-0000-0000000000ee';
    const sucursalId = '55000000-0000-0000-0000-0000000000ed';
    const emisorId = '55000000-0000-0000-0000-0000000000ec';
    const comprobanteId = '55000000-0000-0000-0000-0000000000eb';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-resumen-inverso', 'FE resumen inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE resumen inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    await c.query(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ('${comprobanteId}', '${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}', '01', 'F001', 1, '2026-11-28', 'PEN', 'CONTADO',
               'DOC_6', '20512345678', 'CLIENTE SAC', 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, 'ACEPTADO', gen_random_uuid(), repeat('c', 64))`,
    );
    await c.query(`UPDATE fe.comprobante SET estado = 'ANULADO', version = version + 1 WHERE id = '${comprobanteId}'`);
    return await c.query(await readFile(rutaDb('rollback/02j_fe_resumen_baja.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Las plantillas base que siembra 02k_not_aviso_resumen_baja (spec 55).
const plantillasResumenBaja = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT codigo FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo IN ('FE_RESUMEN_RECHAZADO', 'FE_BAJA_RECHAZADA') ORDER BY codigo`,
    )
  ).rows.map((r) => r.codigo);

// Con una personalización de FE_BAJA_RECHAZADA el inverso de 02k se niega; la transacción se revierte.
async function inversoResumenBajaPersonalizado() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '55000000-0000-0000-0000-0000000000fa';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, version, asunto, cuerpo, plantilla_base_id)
       VALUES (gen_random_uuid(), '${tenantId}', 'FE_BAJA_RECHAZADA', 'Aviso de baja rechazada', 'CORREO', 1,
               'Baja rechazada', '<p>Baja</p>', '55000000-0000-0000-0000-000000000002')`,
    );
    return await c.query(await readFile(rutaDb('rollback/02k_not_aviso_resumen_baja.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// La función, el índice, las políticas de org_lector y el atributo del ítem SUNAT que agrega 02h_fe_consulta_cdr (5).
const OBJETOS_CONSULTA_CDR = ['comprobante_lector', 'comprobantes_sin_cdr', 'envio_lector', 'ix_comprobante_sin_cdr', 'url_consulta_produccion'];
const objetosConsultaCdr = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT proname::text AS o FROM pg_proc WHERE proname = 'comprobantes_sin_cdr'
       UNION ALL SELECT indexname::text FROM pg_indexes WHERE schemaname = 'fe' AND indexname = 'ix_comprobante_sin_cdr'
       UNION ALL SELECT policyname::text FROM pg_policies WHERE schemaname = 'fe' AND policyname IN ('comprobante_lector', 'envio_lector')
       UNION ALL SELECT 'url_consulta_produccion' FROM cat.catalogo_item
        WHERE id = 'ca700000-0000-0000-0020-000000000003' AND atributos ? 'url_consulta_produccion'`,
    )
  ).rows.map((r) => r.o);

// Con un intento YA_REGISTRADO el inverso de 02h_fe_consulta_cdr se niega (spec 56b); la transacción se revierte.
async function inversoConsultaCdrConYaRegistrado() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '56b00000-0000-0000-0000-0000000000ef';
    const empresaId = '56b00000-0000-0000-0000-0000000000ee';
    const sucursalId = '56b00000-0000-0000-0000-0000000000ed';
    const emisorId = '56b00000-0000-0000-0000-0000000000ec';
    const comprobanteId = '56b00000-0000-0000-0000-0000000000eb';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-consulta-inverso', 'FE consulta inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE consulta inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    await c.query(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ('${comprobanteId}', '${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}', '03', 'B001', 1, '2026-11-28', 'PEN', 'CONTADO',
               'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('c', 64))`,
    );
    await c.query(
      `INSERT INTO fe.envio (id, tenant_id, comprobante_id, intento, proveedor, resultado, codigo, enviado_en)
       VALUES (gen_random_uuid(), '${tenantId}', '${comprobanteId}', 1, 'SUNAT', 'YA_REGISTRADO', '1033', now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/02h_fe_consulta_cdr.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// La plantilla base que siembra 02g_not_aviso_envio_por_vencer (spec 56).
const PLANTILLA_ENVIO_POR_VENCER = '56000000-0000-0000-0000-000000000001';
const plantillaEnvioPorVencer = async () =>
  (await ejecutar(urlDb, `SELECT codigo FROM ntf.plantilla WHERE tenant_id IS NULL AND codigo = 'CPE_ENVIO_POR_VENCER'`)).rows.map((r) => r.codigo);

// Con una personalización de CPE_ENVIO_POR_VENCER el inverso de 02g se niega; la transacción se revierte.
async function inversoEnvioPorVencerPersonalizado() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '56000000-0000-0000-0000-0000000000fa';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, version, asunto, cuerpo, plantilla_base_id)
       VALUES (gen_random_uuid(), '${tenantId}', 'CPE_ENVIO_POR_VENCER', 'Aviso de comprobante por vencer', 'CORREO', 1,
               'Comprobante sin enviar', '<p>Comprobante</p>', '${PLANTILLA_ENVIO_POR_VENCER}')`,
    );
    return await c.query(await readFile(rutaDb('rollback/02g_not_aviso_envio_por_vencer.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Columnas y CHECK que agrega 02b_not_plantilla_personalizable (3 en total).
const objetosPlantillaPersonalizable = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name::text AS o FROM information_schema.columns
        WHERE table_schema = 'ntf' AND table_name = 'plantilla' AND column_name IN ('personalizable', 'nombre')
       UNION ALL SELECT conname::text FROM pg_constraint WHERE conname = 'ck_plantilla_nombre'`,
    )
  ).rows.map((r) => r.o);

// Con 02b revertida, un tenant personaliza INTEGRIDAD_ROTA y SUSCRIPCION_POR_VENCER; al reaplicarla, la de
// INTEGRIDAD_ROTA queda inactiva y las dos toman el nombre de su base (spec 47). La transacción se revierte.
async function personalizacionesTrasReaplicarPersonalizable() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(await readFile(rutaDb('rollback/02b_not_plantilla_personalizable.sql'), 'utf8'));
    const tenantId = '47000000-0000-0000-0000-0000000000ff';
    await c.query(
      `INSERT INTO ntf.plantilla (id, tenant_id, codigo, canal, version, asunto, cuerpo, plantilla_base_id)
       VALUES (gen_random_uuid(), '${tenantId}', 'INTEGRIDAD_ROTA', 'CORREO', 1, 'Rota', '<p>Rota</p>', '44000000-0000-0000-0000-000000000004'),
              (gen_random_uuid(), '${tenantId}', 'SUSCRIPCION_POR_VENCER', 'CORREO', 1, 'Vence', '<p>Vence</p>', '44000000-0000-0000-0000-000000000001')`,
    );
    await c.query(await readFile(rutaDb('02b_not_plantilla_personalizable.sql'), 'utf8'));
    const { rows } = await c.query(
      `SELECT codigo, activa, nombre FROM ntf.plantilla WHERE tenant_id = '${tenantId}' ORDER BY codigo`,
    );
    return rows;
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Tabla y función del trigger que agrega 02a_not_bajas (2 en total).
const objetosBajas = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name::text AS o FROM information_schema.tables WHERE table_schema = 'ntf' AND table_name = 'baja'
       UNION ALL SELECT proname::text FROM pg_proc WHERE proname = 'baja_solo_insercion'`,
    )
  ).rows.map((r) => r.o);

// Tabla y función que agrega 01t_not_programacion (2 en total).
const objetosProgramacion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name::text AS o FROM information_schema.tables WHERE table_schema = 'ntf' AND table_name = 'programacion'
       UNION ALL SELECT proname::text FROM pg_proc WHERE proname = 'programaciones_atrasadas'`,
    )
  ).rows.map((r) => r.o);

// Con un mensaje ENCOLADO el inverso de 01o_not se niega (spec 42); la transacción se revierte.
async function inversoNotificacionesConEncolados() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '42000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.mensaje (id, tenant_id, plantilla_id, canal, destino, destino_hash, finalidad, asunto, cuerpo, clave_idempotencia, estado)
       VALUES (gen_random_uuid(), '${tenantId}', '42000000-0000-0000-0000-000000000001', 'CORREO', 'prueba@ejemplo.pe',
               'sha256:prueba', 'TRANSACCIONAL', 'Prueba', '<p>Prueba</p>', gen_random_uuid(), 'ENCOLADO')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01o_not.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una plantilla personalizada por un tenant el inverso de 01q_not_plantillas se niega (spec 43); la transacción se revierte.
async function inversoPlantillasConPersonalizacion() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '43000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.plantilla (id, tenant_id, codigo, canal, version, asunto, cuerpo, plantilla_base_id)
       VALUES (gen_random_uuid(), '${tenantId}', 'PRUEBA_CORREO', 'CORREO', 1, 'Prueba', '<p>Prueba</p>', '42000000-0000-0000-0000-000000000001')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01q_not_plantillas.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una personalización de un aviso de plataforma el inverso de 01s_not_avisos_plataforma se niega (spec 44);
// la transacción se revierte.
async function inversoAvisosConPersonalizacion() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '44000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO ntf.plantilla (id, tenant_id, codigo, canal, version, asunto, cuerpo, plantilla_base_id)
       VALUES (gen_random_uuid(), '${tenantId}', 'TENANT_SUSPENDIDO', 'CORREO', 1, 'Suspendida', '<p>Suspendida</p>', '44000000-0000-0000-0000-000000000002')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01s_not_avisos_plataforma.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Plantillas base de los avisos de plataforma que siembra 01s_not_avisos_plataforma (4 en total).
const plantillasAvisos = async () =>
  (await ejecutar(urlDb, `SELECT codigo FROM ntf.plantilla WHERE tenant_id IS NULL AND id::text LIKE '44000000-%' ORDER BY codigo`)).rows.map(
    (r) => r.codigo,
  );

// Columna, índice y ejemplos de PRUEBA_CORREO que agrega 01q_not_plantillas (3 en total).
const objetosPlantillas = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'plantilla.creado_por' AS o FROM information_schema.columns
        WHERE table_schema = 'ntf' AND table_name = 'plantilla' AND column_name = 'creado_por'
       UNION ALL SELECT indexname FROM pg_indexes WHERE schemaname = 'ntf' AND indexname = 'uq_plantilla_activa_tenant'
       UNION ALL SELECT 'ejemplos' FROM ntf.plantilla
        WHERE id = '42000000-0000-0000-0000-000000000001' AND variables @> '[{"ejemplo":"María Quispe"}]'`,
    )
  ).rows.map((r) => r.o);

// Con un emisor que guarda ids de secretos el inverso de 01p_fe se niega (spec 49); la transacción se revierte.
async function inversoFeConSecretos() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '49000000-0000-0000-0000-0000000000ff';
    const empresaId = '49000000-0000-0000-0000-0000000000fe';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-inverso', 'FE inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE inverso SAC', 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, secreto_credencial_id)
       VALUES (gen_random_uuid(), '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), gen_random_uuid())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01p_fe.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con un comprobante emitido el inverso de 01u_fe_comprobante se niega (spec 51); la transacción se revierte.
async function inversoComprobantesConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '51000000-0000-0000-0000-0000000000ff';
    const empresaId = '51000000-0000-0000-0000-0000000000fe';
    const sucursalId = '51000000-0000-0000-0000-0000000000fd';
    const emisorId = '51000000-0000-0000-0000-0000000000fc';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-cpe-inverso', 'FE comprobante inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE comprobante inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    await c.query(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES (gen_random_uuid(), '${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}', '03', 'B001', 1, '2026-11-24', 'PEN', 'CONTADO',
               'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('c', 64))`,
    );
    return await c.query(await readFile(rutaDb('rollback/01u_fe_comprobante.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Tablas de 01u_fe_comprobante y su catálogo TASA_IGV (4 en total).
const objetosComprobante = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name AS o FROM information_schema.tables
        WHERE table_schema = 'fe' AND table_name IN ('comprobante', 'comprobante_linea', 'comprobante_cuota')
       UNION ALL SELECT codigo FROM cat.catalogo WHERE codigo = 'TASA_IGV'`,
    )
  ).rows.map((r) => r.o);

// La tabla de intentos y las columnas de respuesta que agrega 01x_fe_envio (spec 52).
const objetosEnvio = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name AS o FROM information_schema.tables WHERE table_schema = 'fe' AND table_name = 'envio'
       UNION ALL SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'fe' AND table_name = 'comprobante' AND column_name IN ('cdr_archivo_id', 'respondido_en')`,
    )
  ).rows.map((r) => r.o);

// Con un intento de envío registrado el inverso de 01x_fe_envio se niega (spec 52); la transacción se revierte.
async function inversoEnvioConIntentos() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '52000000-0000-0000-0000-0000000000ef';
    const empresaId = '52000000-0000-0000-0000-0000000000ee';
    const sucursalId = '52000000-0000-0000-0000-0000000000ed';
    const emisorId = '52000000-0000-0000-0000-0000000000ec';
    const comprobanteId = '52000000-0000-0000-0000-0000000000eb';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-envio-inverso', 'FE envío inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE envío inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    await c.query(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ('${comprobanteId}', '${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}', '03', 'B001', 1, '2026-11-25', 'PEN', 'CONTADO',
               'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('c', 64))`,
    );
    await c.query(
      `INSERT INTO fe.envio (id, tenant_id, comprobante_id, intento, proveedor, resultado, enviado_en)
       VALUES (gen_random_uuid(), '${tenantId}', '${comprobanteId}', 1, 'SIMULADO', 'ERROR_TECNICO', now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01x_fe_envio.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Columnas, CHECK e índice que agrega 02c_fe_notas (6 en total).
const objetosNotas = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name::text AS o FROM information_schema.columns
        WHERE table_schema = 'fe' AND table_name = 'comprobante' AND column_name IN ('comprobante_origen_id', 'tipo_nota', 'motivo_nota')
       UNION ALL SELECT conname::text FROM pg_constraint WHERE conname IN ('ck_comprobante_nota', 'ck_comprobante_motivo')
       UNION ALL SELECT indexname::text FROM pg_indexes WHERE schemaname = 'fe' AND indexname = 'ix_comprobante_origen'`,
    )
  ).rows.map((r) => r.o);
const OBJETOS_NOTAS = ['ck_comprobante_motivo', 'ck_comprobante_nota', 'comprobante_origen_id', 'ix_comprobante_origen', 'motivo_nota', 'tipo_nota'];

// Con una nota emitida el inverso de 02c_fe_notas se niega (spec 54); la transacción se revierte.
async function inversoNotasConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '54000000-0000-0000-0000-0000000000ff';
    const empresaId = '54000000-0000-0000-0000-0000000000fe';
    const sucursalId = '54000000-0000-0000-0000-0000000000fd';
    const emisorId = '54000000-0000-0000-0000-0000000000fc';
    const facturaId = '54000000-0000-0000-0000-0000000000fb';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-notas-inverso', 'FE notas inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE notas inverso SAC', 1)`,
    );
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ('${sucursalId}', '${tenantId}', '${empresaId}', 'PRI', 'Principal', '0000', true, 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES ('${emisorId}', '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'CONFIGURADO')`,
    );
    const columnas = `id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                      adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                      total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                      comprobante_origen_id, tipo_nota, motivo_nota`;
    const comunes = `'${tenantId}', '${empresaId}', '${sucursalId}', '${emisorId}'`;
    const montos = `'2026-11-28', 'PEN', 'CONTADO', 'RUC', '20512345671', 'CLIENTE SAC', 'GENERAL', 0.18, 100, 0, 0, 18, 118`;
    await c.query(
      `INSERT INTO fe.comprobante (${columnas}) VALUES
         ('${facturaId}', ${comunes}, '01', 'F001', 1, ${montos}, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('c', 64), NULL, NULL, NULL),
         (gen_random_uuid(), ${comunes}, '07', 'F001', 1, ${montos}, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('d', 64),
          '${facturaId}', '01', 'Anulación de la operación')`,
    );
    return await c.query(await readFile(rutaDb('rollback/02c_fe_notas.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// La tabla que agrega 01z_fe_representacion y la categoría que agrega 01z_arc_categoria_cpe_pdf (spec 53).
const objetosRepresentacion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name AS o FROM information_schema.tables WHERE table_schema = 'fe' AND table_name = 'representacion'
       UNION ALL SELECT codigo FROM arc.categoria WHERE codigo = 'CPE_PDF'`,
    )
  ).rows.map((r) => r.o);

// Con un archivo CPE_PDF el inverso de 01z_arc_categoria_cpe_pdf se niega (spec 53); la transacción se revierte.
async function inversoCategoriaCpePdfConArchivos() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '53000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO arc.archivo (id, tenant_id, categoria, entidad_tipo, entidad_id, nombre_original, estado, origen)
       VALUES (gen_random_uuid(), '${tenantId}', 'CPE_PDF', 'CPE', gen_random_uuid()::text, 'B002-00000125.pdf', 'PENDIENTE_CARGA', 'SISTEMA')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01z_arc_categoria_cpe_pdf.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Columnas, CHECK de sucursal, categoría LOGO y logo en org.tenant_detalle que agrega 01y_org_identidad_empresa
// (spec 17d, 7 en total).
const objetosIdentidadEmpresa = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name AS o FROM information_schema.columns
        WHERE table_schema = 'org' AND table_name = 'empresa' AND column_name IN ('logo_archivo_id', 'telefono', 'correo', 'sitio_web')
       UNION ALL SELECT conname FROM pg_constraint WHERE conname = 'ck_sucursal_telefono_e164'
       UNION ALL SELECT codigo FROM arc.categoria WHERE codigo = 'LOGO'
       UNION ALL SELECT 'tenant_detalle con logo' FROM pg_proc
        WHERE oid = 'org.tenant_detalle(uuid)'::regprocedure AND prosrc LIKE '%logo_archivo_id%'`,
    )
  ).rows.map((r) => r.o);

const OBJETOS_IDENTIDAD_EMPRESA = [
  'LOGO',
  'ck_sucursal_telefono_e164',
  'correo',
  'logo_archivo_id',
  'sitio_web',
  'telefono',
  'tenant_detalle con logo',
];

// Ejecuta `preparar` en una transacción, corre el inverso de 01y_org_identidad_empresa y devuelve el SQLSTATE con
// que falla (o null); la transacción se revierte.
async function inversoIdentidadEmpresaCon(preparar) {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await preparar(c);
    return await c.query(await readFile(rutaDb('rollback/01y_org_identidad_empresa.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

const TENANT_IDENTIDAD = '17d00000-0000-0000-0000-0000000000ff';
const EMPRESA_IDENTIDAD = '17d00000-0000-0000-0000-0000000000fe';

async function insertarEmpresaIdentidad(cliente, contacto = '') {
  await cliente.query(
    `INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${TENANT_IDENTIDAD}', 'identidad-inverso', 'Identidad inverso', 'ACTIVO', 1)`,
  );
  await cliente.query(
    `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version${contacto ? ', telefono' : ''})
     VALUES ('${EMPRESA_IDENTIDAD}', '${TENANT_IDENTIDAD}', '20601234561', 'Identidad inverso SAC', 1${contacto ? `, '${contacto}'` : ''})`,
  );
}

const empresaConTelefono = (cliente) => insertarEmpresaIdentidad(cliente, '+51987654321');

async function archivoLogo(cliente) {
  await cliente.query(`SELECT set_config('app.tenant_id', '${TENANT_IDENTIDAD}', true)`);
  await cliente.query(
    `INSERT INTO arc.archivo (id, tenant_id, categoria, entidad_tipo, entidad_id, nombre_original, estado, creado_por)
     VALUES (gen_random_uuid(), '${TENANT_IDENTIDAD}', 'LOGO', 'EMPRESA', '${EMPRESA_IDENTIDAD}', 'logo.png', 'PENDIENTE_CARGA', gen_random_uuid())`,
  );
}

// Revierte 01y, deja dos sucursales con teléfonos de antes y la reaplica: devuelve cómo quedaron. La transacción se revierte.
async function telefonosSucursalNormalizados() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(await readFile(rutaDb('rollback/01y_org_identidad_empresa.sql'), 'utf8'));
    await insertarEmpresaIdentidad(c);
    await c.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, telefono, version)
       VALUES ('17d00000-0000-0000-0000-0000000000f1', '${TENANT_IDENTIDAD}', '${EMPRESA_IDENTIDAD}', 'PRI', 'Principal', '0000', true, '987 654 321', 1),
              ('17d00000-0000-0000-0000-0000000000f2', '${TENANT_IDENTIDAD}', '${EMPRESA_IDENTIDAD}', 'ANX', 'Anexo', '0001', false, 'anexo 12', 1)`,
    );
    await c.query(await readFile(rutaDb('01y_org_identidad_empresa.sql'), 'utf8'));
    return (await c.query(`SELECT codigo, telefono FROM org.sucursal WHERE empresa_id = '${EMPRESA_IDENTIDAD}' ORDER BY codigo`)).rows;
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Columnas y CHECK que agrega 01w_arc_carga_sistema (spec 52).
const objetosCargaSistema = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name AS o FROM information_schema.columns
        WHERE table_schema = 'arc' AND table_name = 'archivo' AND column_name = 'origen'
       UNION ALL SELECT conname FROM pg_constraint WHERE conname = 'ck_archivo_actor'`,
    )
  ).rows.map((r) => r.o);

// Con un archivo SISTEMA el inverso de 01w_arc_carga_sistema se niega (spec 52); la transacción se revierte.
async function inversoCargaSistemaConArchivos() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '52000000-0000-0000-0000-0000000000ff';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO arc.archivo (id, tenant_id, categoria, entidad_tipo, entidad_id, nombre_original, estado, origen)
       VALUES (gen_random_uuid(), '${tenantId}', 'CPE_XML', 'FE_COMPROBANTE', 'C-1', 'cdr.zip', 'PENDIENTE_CARGA', 'SISTEMA')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01w_arc_carga_sistema.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con un emisor SUNAT el inverso de 01v_fe_sunat_directo se niega (spec 51c); la transacción se revierte.
async function inversoSunatConEmisores() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '51c00000-0000-0000-0000-0000000000ff';
    const empresaId = '51c00000-0000-0000-0000-0000000000fe';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-sunat-inverso', 'FE SUNAT inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE SUNAT inverso SAC', 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES (gen_random_uuid(), '${tenantId}', '${empresaId}', 'SUNAT', gen_random_uuid(), 'CONFIGURADO')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01v_fe_sunat_directo.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con un emisor VERIFICADO el inverso de 01r_fe_prueba se niega (spec 50); la transacción se revierte.
async function inversoFePruebaConVerificados() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '50000000-0000-0000-0000-0000000000ff';
    const empresaId = '50000000-0000-0000-0000-0000000000fe';
    await c.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ('${tenantId}', 'fe-prueba-inverso', 'FE prueba inverso', 'ACTIVO', 1)`);
    await c.query(
      `INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ('${empresaId}', '${tenantId}', '20601234561', 'FE prueba inverso SAC', 1)`,
    );
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado)
       VALUES (gen_random_uuid(), '${tenantId}', '${empresaId}', 'SIMULADO', gen_random_uuid(), 'VERIFICADO')`,
    );
    return await c.query(await readFile(rutaDb('rollback/01r_fe_prueba.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

const columnasPruebaFe = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'fe' AND table_name = 'emisor' AND (column_name LIKE 'prueba%' OR column_name IN ('url_proveedor', 'produccion_habilitada_en', 'produccion_habilitada_por'))`,
    )
  ).rows.length;

const proveedoresFe = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT i.codigo FROM cat.catalogo_item i JOIN cat.catalogo c ON c.id = i.catalogo_id WHERE c.codigo = 'PROVEEDOR_FE' ORDER BY i.codigo`,
    )
  ).rows.map((r) => r.codigo);

// El UPDATE sobre arc.categoria.codigo que 01m_arc_categoria_fk da al rol que migra. Se lee del ACL de la columna:
// has_column_privilege da true a cualquier superusuario.
const updateCodigoCategoria = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT coalesce(bool_or(acl.privilege_type = 'UPDATE' AND acl.grantee = (SELECT oid FROM pg_roles WHERE rolname = current_user)), false) AS tiene
         FROM pg_attribute a
         LEFT JOIN LATERAL aclexplode(a.attacl) acl ON true
        WHERE a.attrelid = 'arc.categoria'::regclass AND a.attname = 'codigo'`,
    )
  ).rows[0].tiene;

// Función e índice que agrega 01m_arc_analisis (2 en total).
const objetosAnalisis = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'arc.archivos_en_analisis_atascados' AS o
        WHERE to_regprocedure('arc.archivos_en_analisis_atascados(timestamptz, integer)') IS NOT NULL
       UNION ALL SELECT indexname FROM pg_indexes WHERE schemaname = 'arc' AND indexname = 'ix_archivo_en_analisis'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

const existeEstadoOutbox = async () =>
  (await ejecutar(urlDb, `SELECT to_regprocedure('sync.estado_outbox()') IS NOT NULL AS existe`)).rows[0].existe;

const MIGRACIONES_SUPABASE = ['20261102000000_seg_supabase_auth.sql', '20261118000000_arc_storage.sql', '20261205000000_cms_storage_mime.sql'];

const bucketArchivos = async () =>
  (await ejecutar(urlDb, `SELECT public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'archivos'`)).rows[0];

// Con un objeto en el bucket el inverso de arc_storage se niega; la transacción se revierte.
async function inversoBucketConObjetos() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('archivos', 'tenant/archivo/1')`);
    return await c.query(await readFile(rutaSupabase('migrations/rollback/20261118000000_arc_storage.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

const existeEsquema = async (esquema) =>
  (await ejecutar(urlDb, `SELECT 1 FROM pg_namespace WHERE nspname = '${esquema}'`)).rowCount === 1;

const triggersAuth = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT tgname FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal ORDER BY tgname`,
    )
  ).rows.map((r) => r.tgname);

// acceso_soporte nace con su version en 01b_seg_soporte, que la prueba vuelve a aplicar antes de revertir 01b_seg_autorizacion.
const columnasExtra = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name || '.' || column_name AS c FROM information_schema.columns
        WHERE table_schema = 'seg' AND table_name <> 'acceso_soporte'
          AND column_name IN ('version', 'obsoleto', 'ultima_sucursal_id') ORDER BY 1`,
    )
  ).rows.map((r) => r.c);

const funcionesAutorizacion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'seg' AND p.proname IN ('permisos_efectivos', 'menu_usuario', 'sucursales_accesibles',
              'versiones_seguridad', 'asignaciones_aplicables', 'subir_version_seguridad') ORDER BY 1`,
    )
  ).rows.map((r) => r.proname);

// Columnas, tabla y función que agrega 01b_seg_membresias (9 en total).
const objetosMembresias = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT table_name || '.' || column_name AS o FROM information_schema.columns
        WHERE table_schema = 'seg' AND (
              (table_name = 'membresia' AND column_name IN ('version', 'motivo', 'cambiado_por', 'cambiado_en'))
           OR (table_name = 'asignacion' AND column_name IN ('revocada_en', 'revocada_por', 'motivo_revocacion')))
       UNION ALL SELECT 'seg.invitacion' WHERE to_regclass('seg.invitacion') IS NOT NULL
       UNION ALL SELECT 'seg.invitacion_por_token' WHERE to_regprocedure('seg.invitacion_por_token(char)') IS NOT NULL
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Tabla, funciones, índices y CHECK que agrega 01b_seg_soporte (7 en total).
const objetosSoporte = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'seg.acceso_soporte' AS o WHERE to_regclass('seg.acceso_soporte') IS NOT NULL
       UNION ALL SELECT 'seg.accesos_soporte_de_agente' WHERE to_regprocedure('seg.accesos_soporte_de_agente(uuid)') IS NOT NULL
       UNION ALL SELECT 'seg.accesos_soporte_por_vencer' WHERE to_regprocedure('seg.accesos_soporte_por_vencer(timestamptz)') IS NOT NULL
       UNION ALL SELECT indexname FROM pg_indexes WHERE schemaname = 'seg' AND tablename = 'evento_seguridad' AND indexname LIKE 'ix_evento_seguridad_%'
       UNION ALL SELECT conname FROM pg_constraint WHERE conname = 'ck_evento_seguridad_tipo'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Funciones y políticas que agrega 01b_seg_tipos_ingreso, y si el CHECK ya admite LOGIN_FALLIDO (5 en total).
const objetosTiposIngreso = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'seg.usuario_para_ingreso' AS o WHERE to_regprocedure('seg.usuario_para_ingreso(text)') IS NOT NULL
       UNION ALL SELECT 'seg.registrar_evento_ingreso'
        WHERE to_regprocedure('seg.registrar_evento_ingreso(varchar, uuid, uuid, jsonb, inet)') IS NOT NULL
       UNION ALL SELECT policyname FROM pg_policies
        WHERE schemaname = 'seg' AND policyname IN ('membresia_ingreso', 'evento_seguridad_ingreso')
       UNION ALL SELECT 'ck_tipo_login_fallido' FROM pg_constraint
        WHERE conname = 'ck_evento_seguridad_tipo' AND pg_get_constraintdef(oid) LIKE '%LOGIN_FALLIDO%'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Con una fila LOGIN_FALLIDO el inverso corta antes de tocar nada; la transacción se revierte.
async function inversoTiposIngresoConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(`INSERT INTO seg.evento_seguridad (tipo) VALUES ('LOGIN_FALLIDO')`);
    return await c.query(await readFile(rutaDb('rollback/01b_seg_tipos_ingreso.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una fila en aud.evento_auditoria el inverso de 01g_aud se niega (TR-RN-028); la transacción se revierte.
async function inversoAuditoriaConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      `INSERT INTO aud.evento_auditoria (id, tenant_id, tipo, origen, accion, entidad_tipo, entidad_id, ocurrido_en)
       VALUES (gen_random_uuid(), gen_random_uuid(), 'OPERACION', 'DIRECTO', 'rest.venta.anular', 'venta', 'V-000981', now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01g_aud.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con una fila en aud.verificacion_integridad el inverso de 01g_aud_integridad se niega; la transacción se revierte.
async function inversoIntegridadConFilas() {
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    const tenantId = '0a000000-0000-0000-0000-0000000000f1';
    await c.query(`SELECT set_config('app.tenant_id', '${tenantId}', true)`);
    await c.query(
      `INSERT INTO aud.verificacion_integridad (id, tenant_id, modo, desde_numero, hasta_numero, ultimo_hash, filas, estado,
                                               iniciada_en, terminada_en)
       VALUES (gen_random_uuid(), '${tenantId}', 'COMPLETA', 0, 0, repeat('0', 64), 0, 'OK', now(), now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01g_aud_integridad.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Índices, tabla, funciones y política que agrega 01g_aud_integridad (8 en total).
const objetosIntegridad = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT indexname AS o FROM pg_indexes WHERE schemaname = 'aud' AND indexname IN
              ('evento_auditoria_sucursal_fecha_ix', 'evento_auditoria_accion_fecha_ix', 'evento_auditoria_entidad_ix')
       UNION ALL SELECT 'aud.verificacion_integridad' WHERE to_regclass('aud.verificacion_integridad') IS NOT NULL
       UNION ALL SELECT 'aud.' || proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'aud' AND proname IN ('verificar_cadena', 'maximo_numero', 'tenants_con_eventos')
       UNION ALL SELECT policyname FROM pg_policies WHERE schemaname = 'aud' AND policyname = 'evento_auditoria_lector'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

const estadoMembresia = async (id) =>
  (await ejecutar(urlDb, `SELECT estado FROM seg.membresia WHERE id = '${id}'`)).rows[0]?.estado;

// Tablas, funciones y política que agrega 01e_sync_relay (7 en total).
const objetosRelay = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'sync.' || relname AS o FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'sync' AND relname IN ('relay_cursor', 'evento_procesado', 'evento_fallido')
       UNION ALL SELECT 'sync.' || proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'sync' AND proname IN ('read_events', 'read_events_ventana', 'validar_lectura_relay')
       UNION ALL SELECT policyname FROM pg_policies WHERE schemaname = 'sync' AND policyname = 'outbox_relay_lectura'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Columnas que agrega 01e_sync_traza a sync.outbox (3 en total).
const columnasTraza = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT column_name AS c FROM information_schema.columns
        WHERE table_schema = 'sync' AND table_name = 'outbox' AND column_name IN ('actor_id', 'ip', 'trace_id') ORDER BY 1`,
    )
  ).rows.map((r) => r.c);

// Tabla, funciones y marca en cat.subir_version_global() que agrega 01f_cat_importacion (7 en total).
const objetosImportacion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'cat.importacion' AS o WHERE to_regclass('cat.importacion') IS NOT NULL
       UNION ALL SELECT 'cat.' || proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'cat' AND proname IN ('importacion_en_curso', 'iniciar_importacion', 'aplicar_lote_importacion',
              'cerrar_bajas_importacion', 'finalizar_importacion')
       UNION ALL SELECT 'subir_version_global con cat.importando' FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'cat' AND proname = 'subir_version_global' AND prosrc LIKE '%cat.importando%'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Tabla y funciones que agrega 01f_cat_feriado (6 en total).
const objetosFeriado = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'cat.feriado' AS o WHERE to_regclass('cat.feriado') IS NOT NULL
       UNION ALL SELECT 'cat.' || proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'cat' AND proname IN ('fechas_feriado', 'feriado_choca', 'items_administracion',
              'guardar_feriado_global', 'eliminar_feriado_global')
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Si cat.items_administracion busca también en los valores de los atributos (01f_cat_items_busqueda).
const buscaEnAtributos = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'cat' AND proname = 'items_administracion' AND prosrc LIKE '%jsonb_each_text%'`,
    )
  ).rowCount === 1;

const feriadosSemilla = async () =>
  Number((await ejecutar(urlDb, `SELECT count(*) AS n FROM cat.feriado WHERE creado_por IS NULL`)).rows[0].n);

const catalogosOficialesNuevos = async () =>
  Number(
    (
      await ejecutar(
        urlDb,
        `SELECT count(*) AS n FROM cat.catalogo WHERE codigo IN ('UBIGEO', 'CIE10', 'UNIDAD_MEDIDA', 'AFECTACION_IGV', 'MONEDA')`,
      )
    ).rows[0].n,
  );

// Tabla, funciones y políticas que agrega 01a_org_alta (5 en total).
const objetosAlta = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'org.aviso_vencimiento' AS o WHERE to_regclass('org.aviso_vencimiento') IS NOT NULL
       UNION ALL SELECT 'org.suscripciones_a_revisar' WHERE to_regprocedure('org.suscripciones_a_revisar(date)') IS NOT NULL
       UNION ALL SELECT 'org.tenant_por_codigo' WHERE to_regprocedure('org.tenant_por_codigo(varchar)') IS NOT NULL
       UNION ALL SELECT policyname FROM pg_policies
        WHERE schemaname = 'org' AND policyname IN ('suscripcion_vencimientos', 'tenant_vencimientos')
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Funciones y políticas que agrega 01a_org_consola (5 en total).
const objetosConsola = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'org.tenants_listar' AS o WHERE to_regprocedure('org.tenants_listar(varchar, varchar, varchar, int, int)') IS NOT NULL
       UNION ALL SELECT 'org.tenant_detalle' WHERE to_regprocedure('org.tenant_detalle(uuid)') IS NOT NULL
       UNION ALL SELECT policyname FROM pg_policies
        WHERE schemaname = 'org' AND policyname IN ('empresa_consola', 'sucursal_consola', 'historial_consola')
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Tabla, funciones, políticas y columna version de proveedor que agrega 01k_idn_cuota (6 en total).
const objetosCuota = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'idn.cuota' AS o WHERE to_regclass('idn.cuota') IS NOT NULL
       UNION ALL SELECT 'idn.' || proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'idn' AND proname IN ('cuotas_del_periodo', 'cuota_detalle')
       UNION ALL SELECT policyname FROM pg_policies WHERE policyname IN ('proveedor_update', 'tenant_cuotas')
       UNION ALL SELECT 'idn.proveedor.version' FROM information_schema.columns
        WHERE table_schema = 'idn' AND table_name = 'proveedor' AND column_name = 'version'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

const triggersSuscripcion = async () =>
  (
    await ejecutar(urlDb, `SELECT tgname FROM pg_trigger WHERE tgrelid = 'org.suscripcion'::regclass AND tgname LIKE '%version%'`)
  ).rows.map((r) => r.tgname);

// Tabla, índice único y política de borrado que agrega 01l_per_contactos (3 en total).
const objetosContactos = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'tabla:' || tablename AS o FROM pg_tables WHERE schemaname = 'per' AND tablename = 'direccion'
       UNION ALL SELECT 'indice:' || indexname FROM pg_indexes WHERE schemaname = 'per' AND indexname = 'uq_contacto_valor'
       UNION ALL SELECT 'politica:' || policyname FROM pg_policies WHERE schemaname = 'per' AND policyname = 'contacto_delete'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Funciones, columnas generadas e índices que agrega 01l_per_busqueda (8 en total).
const objetosBusqueda = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'funcion:' || proname AS o FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'per' AND proname IN ('normalizar_busqueda', 'clave_fonetica')
       UNION ALL SELECT 'columna:' || column_name FROM information_schema.columns
        WHERE table_schema = 'per' AND table_name = 'persona' AND column_name IN ('busqueda_texto', 'busqueda_fonetica')
       UNION ALL SELECT 'indice:' || indexname FROM pg_indexes WHERE schemaname = 'per'
        AND indexname IN ('ix_persona_busqueda_texto', 'ix_persona_busqueda_fonetica', 'ix_persona_documento_prefijo', 'ix_contacto_valor_prefijo')
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

const extensionesBusqueda = async () =>
  (await ejecutar(urlDb, `SELECT extname FROM pg_extension WHERE extname IN ('unaccent', 'pg_trgm', 'btree_gin') ORDER BY 1`)).rows.map((r) => r.extname);

// Tablas y función de solo revocación que agrega 01l_per_consentimientos (3 en total).
const objetosConsentimientos = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'tabla:' || tablename AS o FROM pg_tables WHERE schemaname = 'per' AND tablename IN ('texto_finalidad', 'consentimiento')
       UNION ALL SELECT 'funcion:' || proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'per' AND proname = 'consentimiento_solo_revocacion'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Tablas, columnas de alias e índice que agrega 01l_per_fusion (5 en total).
const objetosFusion = async () =>
  (
    await ejecutar(
      urlDb,
      `SELECT 'tabla:' || tablename AS o FROM pg_tables WHERE schemaname = 'per' AND tablename IN ('fusion', 'par_descartado')
       UNION ALL SELECT 'columna:' || column_name FROM information_schema.columns
        WHERE table_schema = 'per' AND table_name = 'persona' AND column_name IN ('fusionada_en_id', 'fusionada_en')
       UNION ALL SELECT 'indice:' || indexname FROM pg_indexes WHERE schemaname = 'per' AND indexname = 'ix_persona_fusionada_en'
       ORDER BY 1`,
    )
  ).rows.map((r) => r.o);

// Con una persona fusionada el inverso de 01l_per_fusion se niega; la transacción se revierte.
async function inversoFusionConFilas() {
  const tenant = '39000000-0000-0000-0000-0000000000e0';
  const conservada = '39000000-0000-0000-0000-0000000000e1';
  const absorbida = '39000000-0000-0000-0000-0000000000e2';
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      `INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno)
       VALUES ('${conservada}', '${tenant}', 'NATURAL', 'DNI', '45781236', 'Juana', 'Quispe');
       INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno,
                                activo, fusionada_en_id, fusionada_en)
       VALUES ('${absorbida}', '${tenant}', 'NATURAL', 'PASAPORTE', 'P1234567', 'Juana', 'Quispe', false, '${conservada}', now())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01l_per_fusion.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

// Con un consentimiento guardado el inverso de 01l_per_consentimientos se niega; la transacción se revierte.
async function inversoConsentimientosConFilas() {
  const tenant = '37000000-0000-0000-0000-0000000000e0';
  const persona = '37000000-0000-0000-0000-0000000000e1';
  const c = new pg.Client({ connectionString: urlDb });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      `INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno)
       VALUES ('${persona}', '${tenant}', 'NATURAL', 'DNI', '45781236', 'Juana', 'Quispe');
       INSERT INTO per.texto_finalidad (id, tenant_id, finalidad, version, texto, publicado_por)
       VALUES (gen_random_uuid(), '${tenant}', 'PRESTACION', 'v1', repeat('a', 20), gen_random_uuid());
       INSERT INTO per.consentimiento (id, tenant_id, persona_id, finalidad, decision, version_texto, canal, accion_expresa, registrado_por)
       VALUES (gen_random_uuid(), '${tenant}', '${persona}', 'PRESTACION', 'ACEPTA', 'v1', 'WEB', true, gen_random_uuid())`,
    );
    return await c.query(await readFile(rutaDb('rollback/01l_per_consentimientos.sql'), 'utf8')).then(
      () => null,
      (error) => error.code,
    );
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
}

describeConDb('db/ y supabase/migrations', () => {
  test('aplica, pasa las pruebas SQL, revierte y vuelve a aplicar', async () => {
    const dir = rutaDb('');
    const migraciones = CASOS.map((c) => c.migracion);
    expect(await subir({ url: urlDb, dir })).toEqual(expect.arrayContaining(migraciones));
    for (const { esquema } of CASOS) expect(await existeEsquema(esquema)).toBe(true);

    for (const { prueba } of CASOS.filter((caso) => caso.prueba)) await ejecutar(urlDb, await readFile(rutaDb(prueba), 'utf8'));

    // Privilegio mínimo de SazónPOS (spec SP-04, RNF-012).
    expect(await alcanceSazonpos()).toEqual(ALCANCE_SAZONPOS);
    for (const sentencia of SENTENCIAS_PROHIBIDAS_SAZONPOS) {
      expect([sentencia, await errorComoSazonpos(sentencia)]).toEqual([sentencia, '42501']);
    }

    // El inverso de 03i_fe_leyendas se niega con un comprobante que las tiene; sin ellos las quita y se puede reaplicar.
    // Va primero: es la última.
    expect(await objetosLeyendas()).toEqual(OBJETOS_LEYENDAS);
    expect(await inversoLeyendasConComprobante()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03i_fe_leyendas.sql'), 'utf8'));
    expect(await objetosLeyendas()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('03i_fe_leyendas.sql'), 'utf8'));
    expect(await objetosLeyendas()).toEqual(OBJETOS_LEYENDAS);

    // El inverso de 03h_cat_tasa_igv_2027 quita la tasa de 2027. Queda revertida hasta reaplicar
    // 01u_fe_comprobante, que crea el catálogo.
    expect(await itemsTasaIgv()).toEqual(['GENERAL', 'REDUCIDO_RESTAURANTES', 'REDUCIDO_RESTAURANTES_2027']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03h_cat_tasa_igv_2027.sql'), 'utf8'));
    expect(await itemsTasaIgv()).toEqual(['GENERAL', 'REDUCIDO_RESTAURANTES']);

    // El inverso de 03g_contrato_rest_numeracion deja las trece funciones de 03e y retira lo concedido sobre seq y fe.
    // Queda revertida hasta después del inverso de 02z.
    expect(await privilegiosDeNumeracion()).toEqual({ crea_series: true, usa_fe: true, columnas_emisor: ['empresa_id', 'regimen_igv', 'tenant_id'] });
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03g_contrato_rest_numeracion.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual({ ...ALCANCE_SAZONPOS, funciones: FUNCIONES_ANTES_DE_NUMERACION });
    expect(await privilegiosDeNumeracion()).toEqual({ crea_series: false, usa_fe: false, columnas_emisor: [] });

    // El inverso de 03f_seq_series_internas deja seq como lo dejó 01d_seq y se puede reaplicar.
    expect(await seriesInternas()).toEqual({ ambito: true, indice: true, tipos: true });
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03f_seq_series_internas.sql'), 'utf8'));
    expect(await seriesInternas()).toEqual({ ambito: false, indice: false, tipos: false });
    await ejecutar(urlDb, await readFile(rutaDb('03f_seq_series_internas.sql'), 'utf8'));
    expect(await seriesInternas()).toEqual({ ambito: true, indice: true, tipos: true });

    // El inverso de 03e_contrato_rest_usuarios deja las doce funciones de 03d y se puede reaplicar.
    // Queda revertida hasta después del inverso de 02z.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03e_contrato_rest_usuarios.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual({ ...ALCANCE_SAZONPOS, funciones: FUNCIONES_ANTES_DE_USUARIOS });

    // El inverso de 03d_contrato_rest_retiro_roles deja las trece funciones de 03c y se puede reaplicar.
    // Queda revertida hasta después del inverso de 02z.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03d_contrato_rest_retiro_roles.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual(alcanceSazonposSin());

    // El inverso de 03c_contrato_rest_accesos deja las doce funciones de 03b y se puede reaplicar.
    // Queda revertida hasta después del inverso de 02z.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03c_contrato_rest_accesos.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual(alcanceSazonposSin(FUNCION_ACCESOS));

    // El inverso de 03b_contrato_rest_roles deja las once funciones de 03a y se puede reaplicar. También queda revertida
    // hasta después del inverso de 02z.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03b_contrato_rest_roles.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual(alcanceSazonposSin(FUNCION_ACCESOS, FUNCION_ROLES));

    // El inverso de 03a_contrato_rest_organizacion deja las nueve funciones de 02z y se puede reaplicar. También queda
    // revertida hasta después del inverso de 02z.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/03a_contrato_rest_organizacion.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual(alcanceSazonposSin(FUNCION_ACCESOS, FUNCION_ROLES, ...FUNCIONES_ORGANIZACION));
    expect(await lectorUsaContratoRest()).toBe(false);

    // El inverso de 02z_contrato_rest borra el esquema, deja a sus dos roles sin privilegios en la base y se puede reaplicar.
    expect(await privilegiosContratoRest()).toBeGreaterThan(0);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02z_contrato_rest.sql'), 'utf8'));
    expect(await existeEsquema('contrato_rest')).toBe(false);
    expect(await privilegiosContratoRest()).toBe(0);
    await ejecutar(urlDb, await readFile(rutaDb('02z_contrato_rest.sql'), 'utf8'));
    expect(await existeEsquema('contrato_rest')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('03a_contrato_rest_organizacion.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03b_contrato_rest_roles.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03c_contrato_rest_accesos.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03d_contrato_rest_retiro_roles.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03e_contrato_rest_usuarios.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03g_contrato_rest_numeracion.sql'), 'utf8'));
    expect(await alcanceSazonpos()).toEqual(ALCANCE_SAZONPOS);

    // El inverso de 02y_seg_menu_por_producto quita el producto de cada opción y se puede reaplicar. Va después del de 02z.
    expect(await columnasDelMenu()).toEqual([...COLUMNAS_MENU, 'producto_codigo']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02y_seg_menu_por_producto.sql'), 'utf8'));
    expect(await columnasDelMenu()).toEqual(COLUMNAS_MENU);
    await ejecutar(urlDb, await readFile(rutaDb('02y_seg_menu_por_producto.sql'), 'utf8'));
    expect(await columnasDelMenu()).toEqual([...COLUMNAS_MENU, 'producto_codigo']);

    // El inverso de 02x_aud_arco_cancelacion se niega con resultados; sin ellos borra la tabla y la plantilla base, y
    // se puede reaplicar. Va después del de 02y. Queda revertida hasta reaplicar 02s más abajo: su tabla apunta a
    // aud.solicitud_arco y su plantilla vive en ntf.plantilla, que se revierten después.
    expect(await objetosCancelacionArco()).toEqual(OBJETOS_CANCELACION_ARCO);
    expect(await inversoCancelacionConResultado()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02x_aud_arco_cancelacion.sql'), 'utf8'));
    expect(await objetosCancelacionArco()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02x_aud_arco_cancelacion.sql'), 'utf8'));
    expect(await objetosCancelacionArco()).toEqual(OBJETOS_CANCELACION_ARCO);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02x_aud_arco_cancelacion.sql'), 'utf8'));

    // El inverso de 02w_per_anonimizacion se niega con personas anonimizadas; sin ellas quita la columna y el canal
    // ARCO, y se puede reaplicar. Va después del de 02x. Queda revertida hasta reaplicar 01l_per_fusion más abajo.
    expect(await objetosAnonimizacion()).toEqual(OBJETOS_ANONIMIZACION);
    expect(await inversoAnonimizacionConPersona()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02w_per_anonimizacion.sql'), 'utf8'));
    expect(await objetosAnonimizacion()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02w_per_anonimizacion.sql'), 'utf8'));
    expect(await objetosAnonimizacion()).toEqual(OBJETOS_ANONIMIZACION);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02w_per_anonimizacion.sql'), 'utf8'));

    // El inverso de 02v_cms_marco_sitio quita la columna y se puede reaplicar. Va después del de 02w.
    expect(await marcoEnSitio()).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02v_cms_marco_sitio.sql'), 'utf8'));
    expect(await marcoEnSitio()).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('02v_cms_marco_sitio.sql'), 'utf8'));
    expect(await marcoEnSitio()).toBe(true);

    // El inverso de 02u_cms_paginas se niega con archivos CMS_IMAGEN; sin ellos borra las dos tablas y la categoría, y
    // se puede reaplicar. Va después del de 02v.
    expect(await objetosPaginas()).toEqual(OBJETOS_PAGINAS);
    expect(await inversoPaginasConImagen()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02u_cms_paginas.sql'), 'utf8'));
    expect(await objetosPaginas()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02u_cms_paginas.sql'), 'utf8'));
    expect(await objetosPaginas()).toEqual(OBJETOS_PAGINAS);

    // El inverso de 02t_sync_esquemas borra el registro de esquemas, las suscripciones, la función y el trigger, con
    // sus filas, y se puede reaplicar. Va después del de 02u.
    expect(await objetosEsquemasEvento()).toEqual(OBJETOS_ESQUEMAS_EVENTO);
    await ejecutar(urlDb, `INSERT INTO sync.esquema_evento (event_type, schema_version, esquema, productor) VALUES ('inverso72.creado', 1, '{}', 'PLAT')`);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02t_sync_esquemas.sql'), 'utf8'));
    expect(await objetosEsquemasEvento()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02t_sync_esquemas.sql'), 'utf8'));
    expect(await objetosEsquemasEvento()).toEqual(OBJETOS_ESQUEMAS_EVENTO);

    // El inverso de 02s_aud_arco_atencion se niega con solicitudes decididas; sin ellas quita las columnas, la tabla de
    // aportes, la política de borrado, las plantillas base y la categoría de ARC, y se puede reaplicar. Va
    // después del de 02t. Queda revertida hasta reaplicar 02q más abajo: amplía sus tablas.
    expect(await objetosAtencionArco()).toEqual(OBJETOS_ATENCION_ARCO);
    expect(await inversoArcoConSolicitud({ inverso: 'rollback/02s_aud_arco_atencion.sql', decidida: true })).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02s_aud_arco_atencion.sql'), 'utf8'));
    expect(await objetosAtencionArco()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02s_aud_arco_atencion.sql'), 'utf8'));
    expect(await objetosAtencionArco()).toEqual(OBJETOS_ATENCION_ARCO);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02s_aud_arco_atencion.sql'), 'utf8'));

    // El inverso de 02r_fe_tipo_cambio se niega con comprobantes que tienen tipo de cambio; sin ellos borra la columna
    // y sus CHECK, y se puede reaplicar. Va después del de 02s.
    expect(await objetosTipoCambio()).toEqual(OBJETOS_TIPO_CAMBIO);
    expect(await inversoTipoCambioConComprobante()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02r_fe_tipo_cambio.sql'), 'utf8'));
    expect(await objetosTipoCambio()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02r_fe_tipo_cambio.sql'), 'utf8'));
    expect(await objetosTipoCambio()).toEqual(OBJETOS_TIPO_CAMBIO);

    // El inverso de 02q_aud_arco se niega con solicitudes; sin ellas borra las tablas, la función, las plantillas base
    // y la categoría de ARC, y se puede reaplicar. Va después del de 02r. Queda revertida hasta reaplicar 01g_aud:
    // sus plantillas base dependen de las columnas de 02b, que se revierte más abajo.
    expect(await objetosArco()).toEqual(OBJETOS_ARCO);
    expect(await inversoArcoConSolicitud()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02q_aud_arco.sql'), 'utf8'));
    expect(await objetosArco()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02q_aud_arco.sql'), 'utf8'));
    expect(await objetosArco()).toEqual(OBJETOS_ARCO);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02q_aud_arco.sql'), 'utf8'));

    // El inverso de 02p_fe_monitor borra los dos índices del monitor y se puede reaplicar. Va después del de 02q.
    expect(await indicesMonitor()).toEqual(INDICES_MONITOR);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02p_fe_monitor.sql'), 'utf8'));
    expect(await indicesMonitor()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02p_fe_monitor.sql'), 'utf8'));
    expect(await indicesMonitor()).toEqual(INDICES_MONITOR);

    // El inverso de 02o_aud_incidentes se niega con incidentes; sin ellos borra las tablas, las funciones y las
    // plantillas base, y se puede reaplicar. Va después del de 02p. Queda revertida hasta reaplicar 01g_aud, como 02q.
    expect(await objetosIncidentes()).toEqual(OBJETOS_INCIDENTES);
    expect(await inversoIncidentesConIncidente()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02o_aud_incidentes.sql'), 'utf8'));
    expect(await objetosIncidentes()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02o_aud_incidentes.sql'), 'utf8'));
    expect(await objetosIncidentes()).toEqual(OBJETOS_INCIDENTES);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02o_aud_incidentes.sql'), 'utf8'));

    // El inverso de 02n_seg_productos_sitio quita PSI y deja REST, que ya usan los permisos y roles de la prueba de
    // 01b_seg (como los usaría su manifiesto); se puede reaplicar. Va después del de 02o.
    expect(await productosSitio()).toEqual(['PSI=PsicoAgenda', 'REST=SazónPOS']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02n_seg_productos_sitio.sql'), 'utf8'));
    expect(await productosSitio()).toEqual(['REST=SazónPOS']);
    await ejecutar(urlDb, await readFile(rutaDb('02n_seg_productos_sitio.sql'), 'utf8'));
    expect(await productosSitio()).toEqual(['PSI=PsicoAgenda', 'REST=SazónPOS']);

    // El inverso de 02m_cms se niega con archivos CMS_LOGO o CMS_FAVICON; sin ellos borra cms y las dos categorías, y
    // se puede reaplicar. Va después del de 02n; antes se quita 02u_cms_paginas, que vive en cms, y se repone después,
    // igual que la columna de 02v_cms_marco_sitio, que se va con la tabla.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02u_cms_paginas.sql'), 'utf8'));
    expect(await objetosCms()).toEqual(OBJETOS_CMS);
    expect(await inversoCmsConLogo()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02m_cms.sql'), 'utf8'));
    expect(await objetosCms()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02m_cms.sql'), 'utf8'));
    expect(await objetosCms()).toEqual(OBJETOS_CMS);
    await ejecutar(urlDb, await readFile(rutaDb('02u_cms_paginas.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('02v_cms_marco_sitio.sql'), 'utf8'));

    // El inverso de 02l_rep borra la vista, la tabla y los dos esquemas. Va después del de 02m_cms: la vista depende
    // de fe.comprobante, que los inversos de fe de más abajo tocan. Queda revertida hasta reaplicar 02j_fe_resumen_baja.
    expect(await objetosRep()).toEqual(OBJETOS_REP);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02l_rep.sql'), 'utf8'));
    expect(await objetosRep()).toEqual([]);

    // El inverso de 02k_not_aviso_resumen_baja se niega con personalizaciones; sin ellas borra las plantillas base y se
    // puede reaplicar. Va después del de 02l_rep. Queda revertida hasta reaplicar 02g.
    expect(await plantillasResumenBaja()).toEqual(['FE_BAJA_RECHAZADA', 'FE_RESUMEN_RECHAZADO']);
    expect(await inversoResumenBajaPersonalizado()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02k_not_aviso_resumen_baja.sql'), 'utf8'));
    expect(await plantillasResumenBaja()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02k_not_aviso_resumen_baja.sql'), 'utf8'));
    expect(await plantillasResumenBaja()).toEqual(['FE_BAJA_RECHAZADA', 'FE_RESUMEN_RECHAZADO']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02k_not_aviso_resumen_baja.sql'), 'utf8'));

    // El inverso de 02j_fe_resumen_baja se niega con comprobantes ANULADO; sin ellos borra las tablas y restaura el
    // trigger, el índice y la función de 02h, y se puede reaplicar. Queda revertida hasta reaplicar 02h.
    expect((await objetosResumenBaja()).sort()).toEqual(OBJETOS_RESUMEN_BAJA);
    expect(await inversoResumenBajaConAnulado()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02j_fe_resumen_baja.sql'), 'utf8'));
    expect(await objetosResumenBaja()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02j_fe_resumen_baja.sql'), 'utf8'));
    expect((await objetosResumenBaja()).sort()).toEqual(OBJETOS_RESUMEN_BAJA);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02j_fe_resumen_baja.sql'), 'utf8'));

    // El inverso de 02h_fe_consulta_cdr se niega con intentos YA_REGISTRADO; sin ellos restaura los CHECK y el trigger
    // de 01x y 02f, y se puede reaplicar. Va después del de 02j. Queda revertida hasta reaplicar 02f.
    expect((await objetosConsultaCdr()).sort()).toEqual(OBJETOS_CONSULTA_CDR);
    expect(await inversoConsultaCdrConYaRegistrado()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02h_fe_consulta_cdr.sql'), 'utf8'));
    expect(await objetosConsultaCdr()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02h_fe_consulta_cdr.sql'), 'utf8'));
    expect((await objetosConsultaCdr()).sort()).toEqual(OBJETOS_CONSULTA_CDR);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02h_fe_consulta_cdr.sql'), 'utf8'));

    // El inverso de 02g_not_aviso_envio_por_vencer se niega con personalizaciones; sin ellas borra la plantilla base y
    // se puede reaplicar. Va después del de 02h. Queda revertida hasta reaplicar 02d_not_adjuntos.
    expect(await plantillaEnvioPorVencer()).toEqual(['CPE_ENVIO_POR_VENCER']);
    expect(await inversoEnvioPorVencerPersonalizado()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02g_not_aviso_envio_por_vencer.sql'), 'utf8'));
    expect(await plantillaEnvioPorVencer()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02g_not_aviso_envio_por_vencer.sql'), 'utf8'));
    expect(await plantillaEnvioPorVencer()).toEqual(['CPE_ENVIO_POR_VENCER']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02g_not_aviso_envio_por_vencer.sql'), 'utf8'));

    // El inverso de 02f_fe_reintentos se niega con reintentos PENDIENTE; sin ellos borra la tabla, sus funciones y su
    // trigger, y se puede reaplicar. Va después del de 02g. Queda revertida hasta reaplicar 02e_fe_entrega.
    expect((await objetosReintentos()).sort()).toEqual(OBJETOS_REINTENTOS);
    expect(await inversoReintentosConPendiente()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02f_fe_reintentos.sql'), 'utf8'));
    expect(await objetosReintentos()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02f_fe_reintentos.sql'), 'utf8'));
    expect((await objetosReintentos()).sort()).toEqual(OBJETOS_REINTENTOS);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02f_fe_reintentos.sql'), 'utf8'));

    // El inverso de 02e_fe_entrega se niega con entregas; sin ellas borra la tabla y su trigger, y se puede reaplicar.
    // Va después del de 02f_fe_reintentos. Queda revertida hasta reaplicar 01z_fe_representacion.
    expect((await objetosEntrega()).sort()).toEqual(['entrega', 'proteger_entrega']);
    expect(await inversoEntregaConFilas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02e_fe_entrega.sql'), 'utf8'));
    expect(await objetosEntrega()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02e_fe_entrega.sql'), 'utf8'));
    expect((await objetosEntrega()).sort()).toEqual(['entrega', 'proteger_entrega']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02e_fe_entrega.sql'), 'utf8'));

    // El inverso de 02d_not_adjuntos se niega con personalizaciones de CPE_EMITIDO o mensajes con adjuntos; sin ellos
    // borra la tabla, su trigger y la plantilla base, y se puede reaplicar. Va después del de 02e_fe_entrega. Queda
    // revertida hasta reaplicar 02b_not_plantilla_personalizable.
    expect((await objetosAdjuntos()).sort()).toEqual(OBJETOS_ADJUNTOS);
    expect(await inversoAdjuntosCon(personalizacionCpeEmitido)).toBe('55006');
    expect(await inversoAdjuntosCon(mensajeConAdjunto)).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02d_not_adjuntos.sql'), 'utf8'));
    expect(await objetosAdjuntos()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02d_not_adjuntos.sql'), 'utf8'));
    expect((await objetosAdjuntos()).sort()).toEqual(OBJETOS_ADJUNTOS);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02d_not_adjuntos.sql'), 'utf8'));

    // El inverso de 02c_fe_notas se niega con notas; sin ellas quita las columnas, los CHECK y el índice de la nota y
    // repone los CHECK de 01u, y se puede reaplicar. Va después del de 02d_not_adjuntos. Queda revertida hasta
    // reaplicar 01z_fe_representacion.
    expect((await objetosNotas()).sort()).toEqual(OBJETOS_NOTAS);
    expect(await inversoNotasConFilas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02c_fe_notas.sql'), 'utf8'));
    expect(await objetosNotas()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02c_fe_notas.sql'), 'utf8'));
    expect((await objetosNotas()).sort()).toEqual(OBJETOS_NOTAS);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02c_fe_notas.sql'), 'utf8'));

    // El inverso de 02b_not_plantilla_personalizable quita las columnas y el CHECK, y se puede reaplicar; reaplicada
    // sobre personalizaciones, desactiva la de INTEGRIDAD_ROTA y copia el nombre de la base. Va después del de
    // 02c_fe_notas. Queda revertida hasta reaplicar 01o_not y 02a_not_bajas.
    const OBJETOS_PERSONALIZABLE = ['ck_plantilla_nombre', 'nombre', 'personalizable'];
    expect((await objetosPlantillaPersonalizable()).sort()).toEqual(OBJETOS_PERSONALIZABLE);
    expect(await personalizacionesTrasReaplicarPersonalizable()).toEqual([
      { codigo: 'INTEGRIDAD_ROTA', activa: false, nombre: 'Alerta de integridad de la auditoría' },
      { codigo: 'SUSCRIPCION_POR_VENCER', activa: true, nombre: 'Aviso de suscripción por vencer' },
    ]);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02b_not_plantilla_personalizable.sql'), 'utf8'));
    expect(await objetosPlantillaPersonalizable()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02b_not_plantilla_personalizable.sql'), 'utf8'));
    expect((await objetosPlantillaPersonalizable()).sort()).toEqual(OBJETOS_PERSONALIZABLE);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02b_not_plantilla_personalizable.sql'), 'utf8'));

    // El inverso de 02a_not_bajas se niega con bajas; sin ellas borra la tabla y su trigger, y se puede reaplicar.
    // Va después del de 02b_not_plantilla_personalizable. Queda revertida hasta reaplicar 01o_not y 01t_not_programacion.
    expect((await objetosBajas()).sort()).toEqual(['baja', 'baja_solo_insercion']);
    expect(await inversoBajasConFilas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02a_not_bajas.sql'), 'utf8'));
    expect(await objetosBajas()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('02a_not_bajas.sql'), 'utf8'));
    expect((await objetosBajas()).sort()).toEqual(['baja', 'baja_solo_insercion']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02a_not_bajas.sql'), 'utf8'));

    // Los inversos de 01z_fe_representacion (borra la tabla) y de 01z_arc_categoria_cpe_pdf (se niega con archivos
    // CPE_PDF; sin ellos borra la categoría) se pueden reaplicar. Van después del de 02a_not_bajas. Quedan revertidos
    // hasta reaplicar 01x_fe_envio y 01w_arc_carga_sistema.
    expect((await objetosRepresentacion()).sort()).toEqual(['CPE_PDF', 'representacion']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01z_fe_representacion.sql'), 'utf8'));
    expect(await objetosRepresentacion()).toEqual(['CPE_PDF']);
    expect(await inversoCategoriaCpePdfConArchivos()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01z_arc_categoria_cpe_pdf.sql'), 'utf8'));
    expect(await objetosRepresentacion()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01z_arc_categoria_cpe_pdf.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('01z_fe_representacion.sql'), 'utf8'));
    expect((await objetosRepresentacion()).sort()).toEqual(['CPE_PDF', 'representacion']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01z_fe_representacion.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01z_arc_categoria_cpe_pdf.sql'), 'utf8'));

    // El inverso de 01y_org_identidad_empresa se niega con archivos LOGO o empresas con datos de contacto; sin ellos
    // quita las columnas, el CHECK de sucursal y la categoría, y se puede reaplicar. Al reaplicarla normaliza los
    // teléfonos de sucursal que puede y deja los demás. Va después del de 02a_not_bajas.
    expect((await objetosIdentidadEmpresa()).sort()).toEqual(OBJETOS_IDENTIDAD_EMPRESA);
    expect(await inversoIdentidadEmpresaCon(empresaConTelefono)).toBe('55006');
    expect(await inversoIdentidadEmpresaCon(archivoLogo)).toBe('55006');
    expect(await telefonosSucursalNormalizados()).toEqual([
      { codigo: 'ANX', telefono: 'anexo 12' },
      { codigo: 'PRI', telefono: '+51987654321' },
    ]);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01y_org_identidad_empresa.sql'), 'utf8'));
    expect(await objetosIdentidadEmpresa()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01y_org_identidad_empresa.sql'), 'utf8'));
    expect((await objetosIdentidadEmpresa()).sort()).toEqual(OBJETOS_IDENTIDAD_EMPRESA);

    // El inverso de 01x_fe_envio se niega con intentos de envío; sin ellos quita fe.envio y las columnas de respuesta, y
    // se puede reaplicar. Va después del de 01y_org_identidad_empresa. Queda revertida hasta reaplicar 01u_fe_comprobante.
    expect((await objetosEnvio()).sort()).toEqual(['cdr_archivo_id', 'envio', 'respondido_en']);
    expect(await inversoEnvioConIntentos()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01x_fe_envio.sql'), 'utf8'));
    expect(await objetosEnvio()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01x_fe_envio.sql'), 'utf8'));
    expect((await objetosEnvio()).sort()).toEqual(['cdr_archivo_id', 'envio', 'respondido_en']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01x_fe_envio.sql'), 'utf8'));

    // El inverso de 01w_arc_carga_sistema se niega con archivos SISTEMA; sin ellos quita origen y vuelve a exigir
    // actor, y se puede reaplicar. Va después del de 01x_fe_envio. Queda revertida hasta reaplicar 01m_arc.
    expect((await objetosCargaSistema()).sort()).toEqual(['ck_archivo_actor', 'origen']);
    expect(await inversoCargaSistemaConArchivos()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01w_arc_carga_sistema.sql'), 'utf8'));
    expect(await objetosCargaSistema()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01w_arc_carga_sistema.sql'), 'utf8'));
    expect((await objetosCargaSistema()).sort()).toEqual(['ck_archivo_actor', 'origen']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01w_arc_carga_sistema.sql'), 'utf8'));

    // El inverso de 01v_fe_sunat_directo se niega con emisores SUNAT; sin ellos quita el ítem. Va después del de
    // 01w_arc_carga_sistema. Queda revertida hasta reaplicar 01p_fe, 01r_fe_prueba y 01u_fe_comprobante.
    expect(await proveedoresFe()).toEqual(['NUBEFACT', 'SIMULADO', 'SUNAT']);
    expect(await inversoSunatConEmisores()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01v_fe_sunat_directo.sql'), 'utf8'));
    expect(await proveedoresFe()).toEqual(['NUBEFACT', 'SIMULADO']);

    // El inverso de 01u_fe_comprobante se niega con comprobantes; sin ellos borra las tablas y TASA_IGV, y se puede
    // reaplicar. Va después del de 01v_fe_sunat_directo. Queda revertida hasta reaplicar 01p_fe y 01r_fe_prueba.
    expect((await objetosComprobante()).sort()).toEqual(['TASA_IGV', 'comprobante', 'comprobante_cuota', 'comprobante_linea']);
    expect(await inversoComprobantesConFilas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01u_fe_comprobante.sql'), 'utf8'));
    expect(await objetosComprobante()).toEqual([]);

    // El inverso de 01t_not_programacion se niega con programaciones vivas; sin ellas borra la tabla y la función
    // del barrido. Va después del de 01u_fe_comprobante. Queda revertida hasta reaplicar 01o_not y 01q_not_plantillas.
    expect(await objetosProgramacion()).toHaveLength(2);
    expect(await inversoProgramacionesConVivas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01t_not_programacion.sql'), 'utf8'));
    expect(await objetosProgramacion()).toEqual([]);

    // El inverso de 01s_not_avisos_plataforma se niega con personalizaciones; sin ellas borra las cuatro bases y se
    // puede reaplicar. Va después del de 01t_not_programacion.
    expect(await plantillasAvisos()).toEqual(['INTEGRIDAD_ROTA', 'SOPORTE_SOLICITADO', 'SUSCRIPCION_POR_VENCER', 'TENANT_SUSPENDIDO']);
    expect(await inversoAvisosConPersonalizacion()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01s_not_avisos_plataforma.sql'), 'utf8'));
    expect(await plantillasAvisos()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01s_not_avisos_plataforma.sql'), 'utf8'));
    expect(await plantillasAvisos()).toHaveLength(4);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01s_not_avisos_plataforma.sql'), 'utf8'));

    // El inverso de 01r_fe_prueba se niega con emisores verificados; sin ellos quita las columnas de la prueba y
    // NUBEFACT, y se puede reaplicar. Va después del de 01s_not_avisos_plataforma.
    expect(await inversoFePruebaConVerificados()).toBe('55006');
    expect(await columnasPruebaFe()).toBe(9);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01r_fe_prueba.sql'), 'utf8'));
    expect(await columnasPruebaFe()).toBe(0);
    expect(await proveedoresFe()).toEqual(['SIMULADO']);

    // El inverso de 01q_not_plantillas se niega con personalizaciones; sin ellas deja ntf.plantilla como la dejó
    // 01o_not y se puede reaplicar. Va después del de 01r_fe_prueba. Queda revertida hasta reaplicar 01o_not.
    expect(await objetosPlantillas()).toHaveLength(3);
    expect(await inversoPlantillasConPersonalizacion()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01q_not_plantillas.sql'), 'utf8'));
    expect(await objetosPlantillas()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01q_not_plantillas.sql'), 'utf8'));
    expect(await objetosPlantillas()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01q_not_plantillas.sql'), 'utf8'));

    // El inverso de 01p_fe se niega con emisores que guardan secretos; sin ellos borra fe y la semilla de
    // PROVEEDOR_FE, y se puede reaplicar junto con 01r_fe_prueba.
    expect(await inversoFeConSecretos()).toBe('55006');
    expect(await existeEsquema('fe')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01p_fe.sql'), 'utf8'));
    expect(await existeEsquema('fe')).toBe(false);
    expect(await proveedoresFe()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01p_fe.sql'), 'utf8'));
    expect(await proveedoresFe()).toEqual(['SIMULADO']);
    await ejecutar(urlDb, await readFile(rutaDb('01r_fe_prueba.sql'), 'utf8'));
    expect(await proveedoresFe()).toEqual(['NUBEFACT', 'SIMULADO']);
    expect(await columnasPruebaFe()).toBe(9);
    await ejecutar(urlDb, await readFile(rutaDb('01u_fe_comprobante.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03h_cat_tasa_igv_2027.sql'), 'utf8'));
    expect(await objetosComprobante()).toHaveLength(4);
    await ejecutar(urlDb, await readFile(rutaDb('01v_fe_sunat_directo.sql'), 'utf8'));
    expect(await proveedoresFe()).toEqual(['NUBEFACT', 'SIMULADO', 'SUNAT']);
    await ejecutar(urlDb, await readFile(rutaDb('01x_fe_envio.sql'), 'utf8'));
    expect((await objetosEnvio()).sort()).toEqual(['cdr_archivo_id', 'envio', 'respondido_en']);
    await ejecutar(urlDb, await readFile(rutaDb('01z_fe_representacion.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('02c_fe_notas.sql'), 'utf8'));
    expect((await objetosNotas()).sort()).toEqual(OBJETOS_NOTAS);
    await ejecutar(urlDb, await readFile(rutaDb('02e_fe_entrega.sql'), 'utf8'));
    expect((await objetosEntrega()).sort()).toEqual(['entrega', 'proteger_entrega']);
    await ejecutar(urlDb, await readFile(rutaDb('02f_fe_reintentos.sql'), 'utf8'));
    expect((await objetosReintentos()).sort()).toEqual(OBJETOS_REINTENTOS);
    await ejecutar(urlDb, await readFile(rutaDb('02h_fe_consulta_cdr.sql'), 'utf8'));
    expect((await objetosConsultaCdr()).sort()).toEqual(OBJETOS_CONSULTA_CDR);
    await ejecutar(urlDb, await readFile(rutaDb('02j_fe_resumen_baja.sql'), 'utf8'));
    expect((await objetosResumenBaja()).sort()).toEqual(OBJETOS_RESUMEN_BAJA);
    await ejecutar(urlDb, await readFile(rutaDb('02l_rep.sql'), 'utf8'));
    expect(await objetosRep()).toEqual(OBJETOS_REP);
    await ejecutar(urlDb, await readFile(rutaDb('02p_fe_monitor.sql'), 'utf8'));
    expect(await indicesMonitor()).toEqual(INDICES_MONITOR);
    await ejecutar(urlDb, await readFile(rutaDb('02r_fe_tipo_cambio.sql'), 'utf8'));
    expect(await objetosTipoCambio()).toEqual(OBJETOS_TIPO_CAMBIO);
    await ejecutar(urlDb, await readFile(rutaDb('03i_fe_leyendas.sql'), 'utf8'));
    expect(await objetosLeyendas()).toEqual(OBJETOS_LEYENDAS);

    // Después, el de 01o_not se niega con mensajes ENCOLADO; sin ellos borra ntf y se puede reaplicar.
    expect(await inversoNotificacionesConEncolados()).toBe('55006');
    expect(await existeEsquema('ntf')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01o_not.sql'), 'utf8'));
    expect(await existeEsquema('ntf')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01o_not.sql'), 'utf8'));
    expect(await existeEsquema('ntf')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('01q_not_plantillas.sql'), 'utf8'));
    expect(await objetosPlantillas()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('01s_not_avisos_plataforma.sql'), 'utf8'));
    expect(await plantillasAvisos()).toHaveLength(4);
    await ejecutar(urlDb, await readFile(rutaDb('01t_not_programacion.sql'), 'utf8'));
    expect(await objetosProgramacion()).toHaveLength(2);
    await ejecutar(urlDb, await readFile(rutaDb('02a_not_bajas.sql'), 'utf8'));
    expect(await objetosBajas()).toHaveLength(2);
    await ejecutar(urlDb, await readFile(rutaDb('02b_not_plantilla_personalizable.sql'), 'utf8'));
    expect(await objetosPlantillaPersonalizable()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('02d_not_adjuntos.sql'), 'utf8'));
    expect(await objetosAdjuntos()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('02g_not_aviso_envio_por_vencer.sql'), 'utf8'));
    expect(await plantillaEnvioPorVencer()).toEqual(['CPE_ENVIO_POR_VENCER']);
    await ejecutar(urlDb, await readFile(rutaDb('02k_not_aviso_resumen_baja.sql'), 'utf8'));
    expect(await plantillasResumenBaja()).toEqual(['FE_BAJA_RECHAZADA', 'FE_RESUMEN_RECHAZADO']);

    // El inverso de 01n_sec se niega con secretos guardados; sin ellos borra sec y se puede reaplicar.
    expect(await inversoSecretosConFilas()).toBe('55006');
    expect(await existeEsquema('sec')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01n_sec.sql'), 'utf8'));
    expect(await existeEsquema('sec')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01n_sec.sql'), 'utf8'));
    expect(await existeEsquema('sec')).toBe(true);

    // El inverso de 01m_arc_versiones se niega con versiones numero > 1; sin ellas deja arc como lo dejó
    // 01m_arc_analisis. Reaplicada sobre archivos del spec 33, cada versión 1 toma el estado de su archivo.
    expect(await objetosVersiones()).toHaveLength(8);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01m_arc_versiones.sql'), 'utf8'));
    expect(await objetosVersiones()).toEqual([]);
    await insertarArchivosDelSpec33();
    await ejecutar(urlDb, await readFile(rutaDb('01m_arc_versiones.sql'), 'utf8'));
    expect(await objetosVersiones()).toHaveLength(8);
    expect(await estadosRellenados()).toEqual(ESTADOS_ARCHIVO.map((estado) => ({ archivo: estado, version: estado })));
    expect(await inversoVersionesConVersionNueva()).toBe('55006');
    await borrarArchivosDelRelleno();
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01m_arc_versiones.sql'), 'utf8'));

    // El inverso de 01m_arc_categoria_fk le quita al rol que migra el UPDATE sobre arc.categoria.codigo y se puede reaplicar.
    expect(await updateCodigoCategoria()).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01m_arc_categoria_fk.sql'), 'utf8'));
    expect(await updateCodigoCategoria()).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01m_arc_categoria_fk.sql'), 'utf8'));
    expect(await updateCodigoCategoria()).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01m_arc_categoria_fk.sql'), 'utf8'));

    // El inverso de 01m_arc_analisis deja arc como lo dejó 01m_arc y se puede reaplicar. Va antes que el de 01m_arc.
    expect(await objetosAnalisis()).toHaveLength(2);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01m_arc_analisis.sql'), 'utf8'));
    expect(await objetosAnalisis()).toEqual([]);
    expect(await existeEsquema('arc')).toBe(true);

    // El inverso de 01m_arc borra arc y se puede reaplicar.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01m_arc.sql'), 'utf8'));
    expect(await existeEsquema('arc')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01m_arc.sql'), 'utf8'));
    expect(await existeEsquema('arc')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('01m_arc_analisis.sql'), 'utf8'));
    expect(await objetosAnalisis()).toHaveLength(2);
    await ejecutar(urlDb, await readFile(rutaDb('01m_arc_categoria_fk.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('01m_arc_versiones.sql'), 'utf8'));
    expect(await objetosVersiones()).toHaveLength(8);
    await ejecutar(urlDb, await readFile(rutaDb('01w_arc_carga_sistema.sql'), 'utf8'));
    expect((await objetosCargaSistema()).sort()).toEqual(['ck_archivo_actor', 'origen']);
    await ejecutar(urlDb, await readFile(rutaDb('01z_arc_categoria_cpe_pdf.sql'), 'utf8'));
    expect((await objetosRepresentacion()).sort()).toEqual(['CPE_PDF', 'representacion']);

    // El inverso de 01l_per_fusion se niega con personas fusionadas; sin ellas quita alias, fusiones y descartes,
    // y se puede reaplicar (spec 39). Va antes que los demás de per.
    expect(await objetosFusion()).toHaveLength(5);
    expect(await inversoFusionConFilas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_fusion.sql'), 'utf8'));
    expect(await objetosFusion()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_fusion.sql'), 'utf8'));
    expect(await objetosFusion()).toHaveLength(5);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_fusion.sql'), 'utf8'));

    // El inverso de 01l_per_consentimientos se niega con consentimientos; sin ellos quita textos y decisiones,
    // y se puede reaplicar (spec 37).
    expect(await objetosConsentimientos()).toHaveLength(3);
    expect(await inversoConsentimientosConFilas()).toBe('55006');
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_consentimientos.sql'), 'utf8'));
    expect(await objetosConsentimientos()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_consentimientos.sql'), 'utf8'));
    expect(await objetosConsentimientos()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_consentimientos.sql'), 'utf8'));

    // El inverso de 01l_per_contactos deja per como lo dejó 01l_per (spec 32) y va antes que el de 01l_per.
    expect(await objetosContactos()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_contactos.sql'), 'utf8'));
    expect(await objetosContactos()).toEqual([]);
    expect(await existeEsquema('per')).toBe(true);

    // El inverso de 01l_per_busqueda quita funciones, columnas e índices de búsqueda, deja las extensiones
    // y se puede reaplicar (spec 38). Va antes que el de 01l_per.
    expect(await objetosBusqueda()).toHaveLength(8);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_busqueda.sql'), 'utf8'));
    expect(await objetosBusqueda()).toEqual([]);
    expect(await extensionesBusqueda()).toEqual(['btree_gin', 'pg_trgm', 'unaccent']);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_busqueda.sql'), 'utf8'));
    expect(await objetosBusqueda()).toHaveLength(8);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per_busqueda.sql'), 'utf8'));

    // El inverso de 01l_per borra per; ambas se pueden reaplicar.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01l_per.sql'), 'utf8'));
    expect(await existeEsquema('per')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per.sql'), 'utf8'));
    expect(await existeEsquema('per')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_busqueda.sql'), 'utf8'));
    expect(await objetosBusqueda()).toHaveLength(8);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_contactos.sql'), 'utf8'));
    expect(await objetosContactos()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_consentimientos.sql'), 'utf8'));
    expect(await objetosConsentimientos()).toHaveLength(3);
    await ejecutar(urlDb, await readFile(rutaDb('01l_per_fusion.sql'), 'utf8'));
    expect(await objetosFusion()).toHaveLength(5);
    await ejecutar(urlDb, await readFile(rutaDb('02w_per_anonimizacion.sql'), 'utf8'));
    expect(await objetosAnonimizacion()).toEqual(OBJETOS_ANONIMIZACION);

    // El inverso de 01k_idn_cuota deja idn como lo dejó 01j_idn (con el proveedor sembrado) y se puede reaplicar.
    expect(await objetosCuota()).toHaveLength(6);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01k_idn_cuota.sql'), 'utf8'));
    expect(await objetosCuota()).toEqual([]);
    expect(await existeEsquema('idn')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('01k_idn_cuota.sql'), 'utf8'));
    expect(await objetosCuota()).toHaveLength(6);

    // El inverso de 01h_obs_estado_outbox quita la función y la política, y se puede reaplicar (spec 21).
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01h_obs_estado_outbox.sql'), 'utf8'));
    expect(await existeEstadoOutbox()).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01h_obs_estado_outbox.sql'), 'utf8'));
    expect(await existeEstadoOutbox()).toBe(true);

    // El inverso de 01g_aud_integridad se niega con verificaciones; sin ellas deja aud como lo dejó 01g_aud
    // y se puede reaplicar. Va antes que el de 01g_aud.
    expect(await inversoIntegridadConFilas()).toBe('55006');
    expect(await objetosIntegridad()).toHaveLength(8);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01g_aud_integridad.sql'), 'utf8'));
    expect(await objetosIntegridad()).toEqual([]);
    expect(await existeEsquema('aud')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('01g_aud_integridad.sql'), 'utf8'));
    expect(await objetosIntegridad()).toHaveLength(8);

    // El inverso de 01g_aud se niega con filas; sin filas borra aud y se puede reaplicar.
    expect(await inversoAuditoriaConFilas()).toBe('55006');
    expect(await existeEsquema('aud')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01g_aud_integridad.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01g_aud.sql'), 'utf8'));
    expect(await existeEsquema('aud')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01g_aud.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('01g_aud_integridad.sql'), 'utf8'));
    expect(await existeEsquema('aud')).toBe(true);
    expect(await objetosIntegridad()).toHaveLength(8);
    // Los incidentes (02o) y las solicitudes ARCO (02q) quedaron revertidos más arriba: se reaplican sobre aud, ntf
    // (con 02b) y arc ya reaplicados, para que el inverso completo de db/ los encuentre.
    await ejecutar(urlDb, await readFile(rutaDb('02o_aud_incidentes.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('02q_aud_arco.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('02s_aud_arco_atencion.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('02x_aud_arco_cancelacion.sql'), 'utf8'));
    expect(await objetosIncidentes()).toEqual(OBJETOS_INCIDENTES);
    expect(await objetosArco()).toEqual(OBJETOS_ARCO);
    expect(await objetosAtencionArco()).toEqual(OBJETOS_ATENCION_ARCO);
    expect(await objetosCancelacionArco()).toEqual(OBJETOS_CANCELACION_ARCO);

    // El inverso de 01f_cat_tablas_fe borra las definiciones vacías, deja la que tiene ítems y se puede reaplicar.
    // Va antes que el de 01f_cat_importacion: consulta cat.importacion.
    expect(await catalogosFacturacion()).toHaveLength(6);
    await ejecutar(
      urlDb,
      `SELECT cat.guardar_item_global('${ITEM_TRIBUTO_PRUEBA}', NULL, 'ca700000-0000-0000-0000-000000000010', '1000', NULL,
              'IGV Impuesto General a las Ventas', NULL, 1, '{}', '2026-01-01', NULL, true, 'a4000000-0000-0000-0000-000000000901')`,
    );
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01f_cat_tablas_fe.sql'), 'utf8'));
    expect(await catalogosFacturacion()).toEqual(['TRIBUTO']);
    await ejecutar(urlDb, `DELETE FROM cat.catalogo_item WHERE id = '${ITEM_TRIBUTO_PRUEBA}'`);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01f_cat_tablas_fe.sql'), 'utf8'));
    expect(await catalogosFacturacion()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01f_cat_tablas_fe.sql'), 'utf8'));
    expect(await catalogosFacturacion()).toHaveLength(6);

    // El inverso de 01f_cat_items_busqueda deja la búsqueda en código o nombre y se puede reaplicar.
    expect(await buscaEnAtributos()).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01f_cat_items_busqueda.sql'), 'utf8'));
    expect(await buscaEnAtributos()).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01f_cat_items_busqueda.sql'), 'utf8'));
    expect(await buscaEnAtributos()).toBe(true);

    // El inverso de 01f_cat_importacion deja cat como lo dejó 01f_cat (con datos) y se puede reaplicar.
    // Va antes que el de 01f_cat: reemplaza cat.subir_version_global().
    expect(await objetosImportacion()).toHaveLength(7);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01f_cat_importacion.sql'), 'utf8'));
    expect(await objetosImportacion()).toEqual([]);
    expect(await catalogosOficialesNuevos()).toBe(0);

    // El inverso de 01f_cat_feriado deja cat como lo dejó 01f_cat (con datos). Va antes que el de 01f_cat.
    expect(await objetosFeriado()).toHaveLength(6);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01f_cat_feriado.sql'), 'utf8'));
    expect(await objetosFeriado()).toEqual([]);

    // El inverso de 01f_cat borra cat (con datos) y se puede reaplicar. Va primero: cat depende de org y seg.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01f_cat.sql'), 'utf8'));
    expect(await existeEsquema('cat')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01f_cat.sql'), 'utf8'));
    expect(await existeEsquema('cat')).toBe(true);
    await ejecutar(urlDb, await readFile(rutaDb('01f_cat_feriado.sql'), 'utf8'));
    expect(await objetosFeriado()).toHaveLength(6);
    expect(await feriadosSemilla()).toBe(18);
    await ejecutar(urlDb, await readFile(rutaDb('01f_cat_importacion.sql'), 'utf8'));
    expect(await objetosImportacion()).toHaveLength(7);
    expect(await catalogosOficialesNuevos()).toBe(5);
    await ejecutar(urlDb, await readFile(rutaDb('01f_cat_tablas_fe.sql'), 'utf8'));
    expect(await catalogosFacturacion()).toHaveLength(6);

    // El inverso de 01e_sync_traza deja sync.outbox sin actor, IP ni trace (con datos) y se puede reaplicar.
    expect(await columnasTraza()).toEqual(['actor_id', 'ip', 'trace_id']);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01e_sync_traza.sql'), 'utf8'));
    expect(await columnasTraza()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01e_sync_traza.sql'), 'utf8'));
    expect(await columnasTraza()).toEqual(['actor_id', 'ip', 'trace_id']);

    // El inverso de 01e_sync_relay deja sync como lo dejó 01e_sync_outbox (con datos) y se puede reaplicar.
    // Va primero: evento_fallido referencia seg.usuario.
    // 01h depende de evento_fallido: se baja antes y se reaplica después, como en la bajada real.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01h_obs_estado_outbox.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01e_sync_relay.sql'), 'utf8'));
    expect(await objetosRelay()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01e_sync_relay.sql'), 'utf8'));
    expect(await objetosRelay()).toHaveLength(7);
    await ejecutar(urlDb, await readFile(rutaDb('01h_obs_estado_outbox.sql'), 'utf8'));

    // El inverso de 01d_seq borra seq (con datos) y se puede reaplicar. Va primero: seq depende de org y seg.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01d_seq.sql'), 'utf8'));
    expect(await existeEsquema('seq')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01d_seq.sql'), 'utf8'));
    await ejecutar(urlDb, await readFile(rutaDb('03f_seq_series_internas.sql'), 'utf8'));
    expect(await existeEsquema('seq')).toBe(true);

    // El inverso de 02i_cfg_parametro_editable quita la columna (con datos) y deja cfg.valor igual que en 01c_cfg;
    // se puede reaplicar. Va antes que el de 01c_cfg, que borra el esquema.
    expect(await editableEnParametros()).toEqual({ columna: true, funcion: true });
    await ejecutar(urlDb, await readFile(rutaDb('rollback/02i_cfg_parametro_editable.sql'), 'utf8'));
    expect(await editableEnParametros()).toEqual({ columna: false, funcion: false });
    const cuerpoTrasElInverso = await cuerpoDeValor();
    await ejecutar(urlDb, await readFile(rutaDb('02i_cfg_parametro_editable.sql'), 'utf8'));
    expect(await editableEnParametros()).toEqual({ columna: true, funcion: true });

    // El inverso de 01c_cfg borra cfg (con datos) y se puede reaplicar. Va primero: cfg depende de seg.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01c_cfg.sql'), 'utf8'));
    expect(await existeEsquema('cfg')).toBe(false);
    await ejecutar(urlDb, await readFile(rutaDb('01c_cfg.sql'), 'utf8'));
    expect(await existeEsquema('cfg')).toBe(true);
    expect(await cuerpoDeValor()).toBe(cuerpoTrasElInverso);
    await ejecutar(urlDb, await readFile(rutaDb('02i_cfg_parametro_editable.sql'), 'utf8'));

    // El inverso de 01b_seg_tipos_ingreso deja seg como lo dejó 01b_seg_soporte y se puede reaplicar.
    // Va antes que el de 01b_seg_soporte: reemplaza su CHECK. Con filas de los tipos nuevos se niega.
    expect(await inversoTiposIngresoConFilas()).toBe('55006');
    expect(await objetosTiposIngreso()).toHaveLength(5);
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01b_seg_tipos_ingreso.sql'), 'utf8'));
    expect(await objetosTiposIngreso()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01b_seg_tipos_ingreso.sql'), 'utf8'));
    expect(await objetosTiposIngreso()).toHaveLength(5);

    // El inverso de 01b_seg_soporte deja seg como lo dejó 01b_seg_membresias (con datos) y se puede
    // reaplicar. Va antes que el de 01b_seg_membresias: acceso_soporte referencia la membresía.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01b_seg_soporte.sql'), 'utf8'));
    expect(await objetosSoporte()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01b_seg_soporte.sql'), 'utf8'));
    expect(await objetosSoporte()).toHaveLength(7);

    // El inverso de 01b_seg_membresias deja seg como lo dejó 01b_seg_autorizacion (con datos, y la
    // membresía FINALIZADO como SUSPENDIDO). Va primero: reemplaza funciones de autorización.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01b_seg_membresias.sql'), 'utf8'));
    expect(await objetosMembresias()).toEqual([]);
    expect(await estadoMembresia('c1000000-0000-0000-0000-000000000f02')).toBe('SUSPENDIDO');

    // El inverso de 01b_seg_autorizacion deja seg como lo dejó 01b_seg (con datos) y se puede reaplicar.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01b_seg_autorizacion.sql'), 'utf8'));
    expect(await columnasExtra()).toEqual([]);
    expect(await funcionesAutorizacion()).toEqual([]);
    expect(await triggersSuscripcion()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01b_seg_autorizacion.sql'), 'utf8'));
    expect(await funcionesAutorizacion()).toHaveLength(6);
    await ejecutar(urlDb, await readFile(rutaDb('01b_seg_membresias.sql'), 'utf8'));
    expect(await objetosMembresias()).toHaveLength(9);

    // El inverso de 01a_org_consola deja org como lo dejó 01a_org_alta y se puede reaplicar. Va antes que el de 01a_org_alta.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01a_org_consola.sql'), 'utf8'));
    expect(await objetosConsola()).toEqual([]);
    expect(await objetosAlta()).toHaveLength(5);
    await ejecutar(urlDb, await readFile(rutaDb('01a_org_consola.sql'), 'utf8'));
    expect(await objetosConsola()).toHaveLength(5);

    // El inverso de 01a_org_alta deja org como lo dejó 01a_org (con datos) y se puede reaplicar.
    await ejecutar(urlDb, await readFile(rutaDb('rollback/01a_org_alta.sql'), 'utf8'));
    expect(await objetosAlta()).toEqual([]);
    await ejecutar(urlDb, await readFile(rutaDb('01a_org_alta.sql'), 'utf8'));
    expect(await objetosAlta()).toHaveLength(5);

    // supabase/migrations necesita auth.users, storage y los roles de Supabase.
    const dirSupabase = rutaSupabase('migrations');
    await ejecutar(urlDb, await readFile(ruta('./fixtures/simular-supabase.sql'), 'utf8'));
    expect(await subir({ url: urlDb, dir: dirSupabase })).toEqual(MIGRACIONES_SUPABASE);
    await ejecutar(urlDb, await readFile(rutaSupabase('tests/seg_supabase_auth.test.sql'), 'utf8'));
    // El bucket de TR-ARC nace privado, con 25 MB y los 8 MIME de las categorías; el CMS suma SVG e ICO (spec 83). Con
    // objetos no se revierte.
    expect(await bucketArchivos()).toMatchObject({ public: false, file_size_limit: '26214400' });
    expect((await bucketArchivos()).allowed_mime_types).toHaveLength(11);
    expect((await bucketArchivos()).allowed_mime_types).toEqual(expect.arrayContaining(['image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon']));
    expect(await inversoBucketConObjetos()).toBe('55006');
    expect(await bajar({ url: urlDb, dir: dirSupabase })).toEqual([...MIGRACIONES_SUPABASE].reverse());
    expect(await triggersAuth()).toEqual([]);
    expect(await bucketArchivos()).toBeUndefined();

    expect(await bajar({ url: urlDb, dir })).toEqual(expect.arrayContaining(migraciones));
    for (const { esquema } of CASOS) expect(await existeEsquema(esquema)).toBe(false);

    expect(await subir({ url: urlDb, dir })).toEqual(expect.arrayContaining(migraciones));
    for (const { esquema } of CASOS) expect(await existeEsquema(esquema)).toBe(true);
    expect(await subir({ url: urlDb, dir: dirSupabase })).toEqual(MIGRACIONES_SUPABASE);
    expect(await triggersAuth()).toEqual(['trg_auth_usuario_correo', 'trg_auth_usuario_creado']);
    expect(await bucketArchivos()).toBeDefined();
    // También con los esquemas de Supabase y sus migraciones.
    expect(await alcanceSazonpos()).toEqual(ALCANCE_SAZONPOS);
  }, TIMEOUT_MS);
});
