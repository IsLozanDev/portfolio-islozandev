import { readFile } from 'node:fs/promises';
import { AplicarManifiesto } from '../src/application/aplicar-manifiesto.js';
import { ManifiestoRepositorioTypeOrm } from '../src/infrastructure/typeorm/manifiesto.repositorio.js';
import { crearEntorno, type Entorno } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

/** Raíces del menú que arma seg.menu_usuario con el manifiesto PLAT real aplicado. */
describeConDb('Menú del manifiesto PLAT (specs 17a, 18, 19d y 19e, PostgreSQL 16)', () => {
  let e: Entorno;

  const idDeRol = async (codigo: string): Promise<string> =>
    (await e.dataSource.query('SELECT id FROM seg.rol WHERE codigo = $1 AND tenant_id IS NULL', [codigo]))[0].id;

  /** Miembro ACTIVO del tenant con el rol dado, alcance TENANT; devuelve las opciones de su menú. */
  async function menuCon(rol: string): Promise<string[]> {
    const tenant = await e.sembrar.tenant();
    const { sucursales } = await e.sembrar.organizacion(tenant);
    const { membresiaId, usuarioId } = await e.sembrar.membresia(tenant, 'ACTIVO', true);
    await e.sembrar.asignacion(tenant, membresiaId, { rolId: await idDeRol(rol) });
    const filas: { codigo: string }[] = await e.en(tenant, () =>
      e.uow.run(() => e.uow.manager.query('SELECT codigo FROM seg.menu_usuario($1, $2, $3, NULL) ORDER BY orden, codigo', [usuarioId, tenant, sucursales[0]])),
    );
    return filas.map((fila) => fila.codigo);
  }

  beforeAll(async () => {
    e = await crearEntorno();
    const plat = JSON.parse(await readFile(new URL('../manifiesto/plat.manifiesto.json', import.meta.url), 'utf8'));
    await new AplicarManifiesto(new ManifiestoRepositorioTypeOrm(e.dataSource, e.ids)).ejecutar(plat);
  });

  afterAll(() => e?.cerrar());

  it('el propietario ve «Organización» con empresas, sucursales y unidades, y de «Consola» solo Catálogos, Feriados e Incidentes de datos', async () => {
    const menu = await menuCon('PLAT_PROPIETARIO');

    expect(menu).toEqual(expect.arrayContaining(['plat.organizacion', 'plat.organizacion.empresas', 'plat.organizacion.sucursales', 'plat.organizacion.unidades']));
    // Tiene item_gestionar (spec 19d) e incidente.gestionar (spec 63): la consola se los muestra, pero fuera del operador la API responde 403 OPERADOR_REQUERIDO.
    expect(menu.filter((codigo) => codigo.startsWith('plat.consola')).sort()).toEqual([
      'plat.consola',
      'plat.consola.catalogos',
      'plat.consola.feriados',
      'plat.consola.incidentes',
    ]);
  });

  it('el propietario ve «Bitácora» y «Soporte» en Seguridad (spec 18)', async () => {
    expect(await menuCon('PLAT_PROPIETARIO')).toEqual(expect.arrayContaining(['plat.seguridad', 'plat.seguridad.bitacora', 'plat.seguridad.soporte']));
  });

  it('el administrador de seguridad ve «Bitácora» pero no «Soporte»', async () => {
    const menu = await menuCon('PLAT_ADMIN_SEGURIDAD');
    expect(menu).toContain('plat.seguridad.bitacora');
    expect(menu).not.toContain('plat.seguridad.soporte');
  });

  it('el agente de soporte ve «Consola» con Tenants y Soporte, y nada más', async () => {
    expect([...(await menuCon('PLAT_AGENTE_SOPORTE'))].sort()).toEqual(['plat.consola', 'plat.consola.soporte', 'plat.consola.tenants']);
  });

  it('el administrador de tenants ve «Consola» con Tenants y las cuotas y proveedores DNI/RUC (spec 29), y no ve «Organización»', async () => {
    const menu = await menuCon('PLAT_ADMIN_TENANTS');

    expect([...menu].sort()).toEqual(['plat.consola', 'plat.consola.identidad_cuotas', 'plat.consola.identidad_proveedores', 'plat.consola.tenants']);
  });
});
