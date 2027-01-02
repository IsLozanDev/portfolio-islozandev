import { Ajv } from 'ajv';
import { readFile } from 'node:fs/promises';
import { Manifiesto } from '../src/domain/manifiesto.js';

const PERMISOS_SENSIBLES = [
  'rest.caja.reembolsar',
  'rest.empleado.editar_remuneracion',
  'rest.inventario.ajustar_stock',
  'rest.pago.anular',
  'rest.pago.reembolsar',
  'rest.pedido.anular',
  'rest.pedido.eliminar',
];

const PERMISOS_POR_ROL = {
  REST_ADMIN_LOCAL: 108,
  REST_ENCARGADO: 106,
  REST_CAJERO: 43,
  REST_MOZO: 15,
  REST_COCINA: 21,
  REST_REPARTIDOR: 4,
  REST_PERSONAL: 1,
};

const TIPOS_DE_EVENTO = [
  'rest.pedido.registrado',
  'rest.pedido.estado_cambiado',
  'rest.pedido.anulado',
  'rest.pago.registrado',
  'rest.inventario.movimiento_registrado',
];
const NOMBRE_DE_CAMPO_PERSONAL = /nombre|telefono|phone|correo|email|documento|direccion|cliente|nota|motivo/;

interface EventoDeclarado {
  tipo: string;
  schema_version: number;
  publico: boolean;
  esquema: { properties: Record<string, object>; required: string[]; additionalProperties: boolean };
}

interface RolesLegados {
  equivalencias: Record<string, string>;
  sin_rol_rest: string[];
}

const leerJson = async (archivo: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../manifiesto/${archivo}`, import.meta.url), 'utf8'));

describe('Manifiesto REST 1.8.0 (specs SP-03, SP-11, SP-13, SP-14, SP-15b, SP-16 a SP-18 y SP-21)', () => {
  let manifiesto: Manifiesto;

  beforeAll(async () => {
    manifiesto = Manifiesto.leer(await leerJson('rest.manifiesto.json'));
  });

  it('es del producto REST en su versión 1.8.0', () => {
    expect([manifiesto.productoCodigo, manifiesto.nombre, manifiesto.version]).toEqual(['REST', 'SazónPOS', '1.8.0']);
  });

  it('declara 108 permisos rest.* en 24 recursos, todos con alcance mínimo SUCURSAL', () => {
    const recursos = new Set(manifiesto.permisos.map((permiso) => permiso.codigo.split('.')[1]));
    expect(manifiesto.permisos).toHaveLength(108);
    expect(recursos.size).toBe(24);
    expect(manifiesto.permisos.every((permiso) => permiso.codigo.startsWith('rest.') && permiso.alcanceMinimo === 'SUCURSAL')).toBe(true);
  });

  it('SP-16: la exoneración de la Amazonía se declara por sucursal y nace apagada', async () => {
    const { parametros } = (await leerJson('rest.manifiesto.json')) as { parametros: { codigo: string }[] };
    expect(parametros).toHaveLength(6);
    expect(parametros.find(({ codigo }) => codigo === 'rest.impuestos.exoneracion_amazonia')).toMatchObject({
      tipo: 'BOOLEANO',
      valor_defecto: false,
      alcance_maximo: 'SUCURSAL',
    });
  });

  it('marca como sensibles solo los siete de la matriz', () => {
    const sensibles = manifiesto.permisos.filter((permiso) => permiso.sensible).map((permiso) => permiso.codigo);
    expect(sensibles.sort()).toEqual(PERMISOS_SENSIBLES);
  });

  it('declara los siete roles con sus conteos y sin permisos de plataforma', () => {
    const conteos = Object.fromEntries(manifiesto.roles.map((rol) => [rol.codigo, rol.permisos.length]));
    expect(conteos).toEqual(PERMISOS_POR_ROL);
    expect(manifiesto.roles.flatMap((rol) => rol.permisos).some((codigo) => codigo.startsWith('plat.'))).toBe(false);
  });

  it('los permisos nuevos heredan los roles del plat.* que reemplazan', () => {
    const rolesCon = (codigo: string) => manifiesto.roles.filter((rol) => rol.permisos.includes(codigo)).map((rol) => rol.codigo);
    expect(rolesCon('rest.restaurante.editar')).toEqual(['REST_ADMIN_LOCAL', 'REST_ENCARGADO']);
    expect(rolesCon('rest.maestro.ver')).toHaveLength(7);
  });

  it('SP-15b: administrador, encargado y cajero registran movimientos de caja', () => {
    const roles = manifiesto.roles.filter((rol) => rol.permisos.includes('rest.caja.registrar_movimiento')).map((rol) => rol.codigo);
    expect(roles).toEqual(['REST_ADMIN_LOCAL', 'REST_ENCARGADO', 'REST_CAJERO']);
  });

  it('SP-17: administrador, encargado y cajero emiten comprobantes', () => {
    const roles = manifiesto.roles.filter((rol) => rol.permisos.includes('rest.comprobante.emitir')).map((rol) => rol.codigo);
    expect(roles).toEqual(['REST_ADMIN_LOCAL', 'REST_ENCARGADO', 'REST_CAJERO']);
  });

  it('SP-21: cocina ve y marca sus platos, y no administra estaciones', () => {
    const rolesCon = (codigo: string) => manifiesto.roles.filter((rol) => rol.permisos.includes(codigo)).map((rol) => rol.codigo);
    expect(rolesCon('rest.estacion.administrar')).toEqual(['REST_ADMIN_LOCAL', 'REST_ENCARGADO']);
    expect(rolesCon('rest.kds.ver')).toEqual(['REST_ADMIN_LOCAL', 'REST_ENCARGADO', 'REST_COCINA']);
    expect(rolesCon('rest.kds.marcar')).toEqual(['REST_ADMIN_LOCAL', 'REST_ENCARGADO', 'REST_COCINA']);
    expect(manifiesto.opciones.find((opcion) => opcion.codigo === 'rest.cocina')).toMatchObject({ ruta: '/cocina', permisos: ['rest.kds.ver'] });
  });

  it('SP-11: el mozo crea pedidos y cambia su estado, pero no los anula', () => {
    const permisosDePedido = manifiesto.roles.find((rol) => rol.codigo === 'REST_MOZO')?.permisos.filter((codigo) => codigo.startsWith('rest.pedido.'));
    expect(permisosDePedido).toEqual(['rest.pedido.cambiar_estado', 'rest.pedido.crear', 'rest.pedido.ver']);
  });

  it('tiene 3 módulos y 18 opciones: 3 raíces sin ruta ni permisos y 15 pantallas con ruta y un permiso', () => {
    const raices = manifiesto.opciones.filter((opcion) => opcion.padre === null);
    const pantallas = manifiesto.opciones.filter((opcion) => opcion.padre !== null);
    expect(manifiesto.modulos.map((modulo) => modulo.codigo)).toEqual(['general', 'operaciones', 'administracion']);
    expect(raices.map((raiz) => [raiz.codigo, raiz.ruta, raiz.permisos])).toEqual([
      ['rest.general', null, []],
      ['rest.operaciones', null, []],
      ['rest.administracion', null, []],
    ]);
    expect(pantallas).toHaveLength(15);
    expect(pantallas.every((pantalla) => pantalla.ruta !== null && pantalla.permisos.length === 1)).toBe(true);
  });

  it('no trae las pantallas de usuarios ni de roles: viven en plataforma-admin', () => {
    const codigos = manifiesto.opciones.map((opcion) => opcion.codigo);
    expect(codigos).not.toContain('rest.usuarios');
    expect(codigos).not.toContain('rest.roles');
  });

  describe('eventos (SP-14)', () => {
    let eventos: EventoDeclarado[];

    beforeAll(async () => {
      ({ eventos } = (await leerJson('rest.manifiesto.json')) as { eventos: EventoDeclarado[] });
    });

    it('declara los cinco tipos en su versión 1, sin publicarlos hacia afuera', () => {
      expect(eventos.map(({ tipo }) => tipo)).toEqual(TIPOS_DE_EVENTO);
      expect(eventos.every(({ schema_version, publico }) => schema_version === 1 && !publico)).toBe(true);
    });

    it('sus esquemas compilan, son cerrados y no admiten datos personales', () => {
      const ajv = new Ajv({ strict: true });
      for (const { esquema } of eventos) {
        expect(() => ajv.compile(esquema)).not.toThrow();
        expect(esquema.additionalProperties).toBe(false);
        expect(Object.keys(esquema.properties).filter((campo) => NOMBRE_DE_CAMPO_PERSONAL.test(campo))).toEqual([]);
      }
    });
  });

  describe('roles legados del restaurante (rest.roles-legados.json)', () => {
    let legados: RolesLegados;

    beforeAll(async () => {
      legados = (await leerJson('rest.roles-legados.json')) as RolesLegados;
    });

    it('cada rol legado apunta a un rol predefinido del manifiesto y todos los roles REST tienen origen', () => {
      const predefinidos = manifiesto.roles.map((rol) => rol.codigo);
      const destinos = new Set(Object.values(legados.equivalencias));
      expect([...destinos].filter((destino) => !predefinidos.includes(destino))).toEqual([]);
      expect([...destinos].sort()).toEqual([...predefinidos].sort());
    });

    it('ningún rol legado tiene equivalencia y a la vez está marcado sin rol REST', () => {
      expect(legados.sin_rol_rest).toEqual(['customer', 'super_admin']);
      expect(legados.sin_rol_rest.filter((legado) => legado in legados.equivalencias)).toEqual([]);
    });
  });
});
