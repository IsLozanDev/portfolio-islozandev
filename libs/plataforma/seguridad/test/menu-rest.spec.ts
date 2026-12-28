import { readFile } from 'node:fs/promises';
import { AplicarManifiesto } from '../src/application/aplicar-manifiesto.js';
import { ObtenerMiContexto, type MiContexto } from '../src/application/obtener-mi-contexto.js';
import { ResolverPermisos } from '../src/application/resolver-permisos.js';
import { ManifiestoRepositorioTypeOrm } from '../src/infrastructure/typeorm/manifiesto.repositorio.js';
import { PermisosSqlRepositorio } from '../src/infrastructure/typeorm/permisos.sql.repositorio.js';
import { crearEntorno, type Entorno } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

const OPCIONES_REST = 17;
const esDe = (producto: string) => (codigo: string) => codigo.startsWith(`${producto.toLowerCase()}.`);

/** Los dos manifiestos reales aplicados y el contexto resuelto contra seg; sin caché, para leer siempre la base. */
describeConDb('Menú y permisos con los manifiestos PLAT y REST (spec SP-03, PostgreSQL 16)', () => {
  let e: Entorno;
  let miContexto: ObtenerMiContexto;

  const leerManifiesto = async (archivo: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../manifiesto/${archivo}`, import.meta.url), 'utf8'));
  const idDeRol = async (codigo: string): Promise<string> =>
    (await e.dataSource.query('SELECT id FROM seg.rol WHERE codigo = $1 AND tenant_id IS NULL', [codigo]))[0].id;
  const menuDe = (contexto: MiContexto) => contexto.menu.map((opcion) => opcion.codigo);

  async function tenantConSucursal(estadoSuscripcion?: 'ACTIVA' | 'VENCIDA') {
    const tenantId = await e.sembrar.tenant();
    if (estadoSuscripcion) await e.sembrar.suscripcion(tenantId, 'REST', estadoSuscripcion);
    const { sucursales } = await e.sembrar.organizacion(tenantId);
    return { tenantId, sucursalId: sucursales[0] };
  }

  async function mozoEn({ tenantId, sucursalId }: { tenantId: string; sucursalId: string }): Promise<string> {
    const { membresiaId, usuarioId } = await e.sembrar.membresia(tenantId);
    await e.sembrar.asignacion(tenantId, membresiaId, { rolId: await idDeRol('REST_MOZO') }, {}, { alcance: 'SUCURSAL', sucursalId });
    return usuarioId;
  }

  async function miembroConRoles(tenantId: string, roles: readonly string[]): Promise<string> {
    const { membresiaId, usuarioId } = await e.sembrar.membresia(tenantId);
    for (const rol of roles) await e.sembrar.asignacion(tenantId, membresiaId, { rolId: await idDeRol(rol) });
    return usuarioId;
  }

  beforeAll(async () => {
    e = await crearEntorno();
    const aplicar = new AplicarManifiesto(new ManifiestoRepositorioTypeOrm(e.dataSource, e.ids));
    await aplicar.ejecutar(await leerManifiesto('plat.manifiesto.json'));
    await aplicar.ejecutar(await leerManifiesto('rest.manifiesto.json'));

    const permisos = new PermisosSqlRepositorio(e.uow, e.contexto);
    const sinCache = { leer: async () => null, guardar: async () => undefined, invalidarTenant: async () => undefined };
    miContexto = new ObtenerMiContexto(
      e.uow,
      e.contexto,
      permisos,
      // Sin membresía no se guarda la última sucursal: esa escritura en segundo plano no es de esta prueba.
      { deUsuario: async () => null },
      { recordar: async () => undefined },
      new ResolverPermisos(e.uow, e.contexto, permisos, sinCache),
      { resolver: { ejecutar: async () => null }, lectura: { permisosDeOpciones: async () => new Map() } },
    );
  });

  afterAll(() => e?.cerrar());

  it('un mozo ve en REST solo sus opciones, con la raíz, y nada en PLAT', async () => {
    const local = await tenantConSucursal('ACTIVA');
    const usuarioId = await mozoEn(local);
    const consulta = { usuarioId, tenantId: local.tenantId };

    const enRest = menuDe(await miContexto.ejecutar({ ...consulta, productoMenu: 'REST' }));
    expect(enRest).toEqual(expect.arrayContaining(['rest.general', 'rest.pedidos']));
    expect(enRest.every(esDe('REST'))).toBe(true);
    expect(menuDe(await miContexto.ejecutar(consulta))).toEqual([]);
  });

  it('el propietario con REST_ADMIN_LOCAL ve en PLAT lo mismo que sin él, y en REST las 17 opciones', async () => {
    const { tenantId, sucursalId } = await tenantConSucursal('ACTIVA');
    const soloPropietario = await miembroConRoles(tenantId, ['PLAT_PROPIETARIO']);
    const conRest = await miembroConRoles(tenantId, ['PLAT_PROPIETARIO', 'REST_ADMIN_LOCAL']);
    const contextoDe = (usuarioId: string, productoMenu?: string) => miContexto.ejecutar({ usuarioId, tenantId, sucursalSolicitada: sucursalId, productoMenu });

    const enPlat = await contextoDe(conRest);
    expect(enPlat.menu).toEqual((await contextoDe(soloPropietario)).menu);
    expect(menuDe(enPlat).every(esDe('PLAT'))).toBe(true);

    const enRest = await contextoDe(conRest, 'REST');
    expect(enRest.menu).toHaveLength(OPCIONES_REST);
    expect(menuDe(enRest).every(esDe('REST'))).toBe(true);

    expect(enRest.permisos).toEqual(enPlat.permisos);
    expect(enPlat.permisos.some(esDe('PLAT'))).toBe(true);
    expect(enPlat.permisos.some(esDe('REST'))).toBe(true);
  });

  it.each([undefined, 'VENCIDA'] as const)('con la suscripción REST en %s, el mozo no tiene permisos ni menú de REST', async (estadoSuscripcion) => {
    const local = await tenantConSucursal(estadoSuscripcion);
    const usuarioId = await mozoEn(local);
    const { permisos, menu } = await miContexto.ejecutar({ usuarioId, tenantId: local.tenantId, productoMenu: 'REST' });
    expect({ permisos, menu }).toEqual({ permisos: [], menu: [] });
  });

  it('PLAT_CAJA en alcance TENANT da plat.fe.emitir y no la nota de crédito', async () => {
    const { tenantId, sucursalId } = await tenantConSucursal('ACTIVA');
    const usuarioId = await miembroConRoles(tenantId, ['PLAT_CAJA']);
    const { permisos } = await miContexto.ejecutar({ usuarioId, tenantId, sucursalSolicitada: sucursalId });
    expect(permisos).toContain('plat.fe.emitir');
    expect(permisos).not.toContain('plat.fe.nota_credito');
  });

  it('RNF-010: el rol REST que el usuario tiene en otro tenant no aporta permisos ni menú en este', async () => {
    const propio = await tenantConSucursal('ACTIVA');
    const ajeno = await tenantConSucursal('ACTIVA');
    const usuarioId = await mozoEn(propio);
    const [{ id: membresiaAjena }] = await e.dataSource.query(
      `INSERT INTO seg.membresia (id, usuario_id, tenant_id, estado, desde) VALUES (gen_random_uuid(), $1, $2, 'ACTIVO', now() - interval '1 day') RETURNING id`,
      [usuarioId, ajeno.tenantId],
    );
    await e.sembrar.asignacion(ajeno.tenantId, membresiaAjena, { rolId: await idDeRol('REST_ADMIN_LOCAL') });

    const { permisos, menu, sucursales } = await miContexto.ejecutar({ usuarioId, tenantId: propio.tenantId, productoMenu: 'REST' });
    expect(sucursales.map((sucursal) => sucursal.id)).toEqual([propio.sucursalId]);
    expect(permisos).toHaveLength(13);
    expect(menu.map((opcion) => opcion.codigo)).not.toContain('rest.carta');
  });
});
