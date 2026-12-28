import { readFile } from 'node:fs/promises';
import { PERMISOS_AUD } from '../src/domain/permisos-aud.js';

// El manifiesto PLAT vive en seguridad (lo aplica su CLI); aquí se lee como archivo, no se importa.
const RUTA_MANIFIESTO = new URL('../../seguridad/manifiesto/plat.manifiesto.json', import.meta.url);

interface Manifiesto {
  version: string;
  permisos: { codigo: string; alcance_minimo: string; sensible: boolean }[];
  opciones: { permisos: string[] }[];
  roles_predefinidos: { codigo: string; permisos: string[] }[];
  parametros: { codigo: string; tipo: string; valor_defecto: unknown; alcance_maximo: string; editable?: boolean }[];
}

describe('Manifiesto PLAT 1.27.0: parte de aud (spec 20b)', () => {
  let manifiesto: Manifiesto;
  const permisosDe = (rol: string) => manifiesto.roles_predefinidos.find((predefinido) => predefinido.codigo === rol)?.permisos ?? [];

  beforeAll(async () => {
    manifiesto = JSON.parse(await readFile(RUTA_MANIFIESTO, 'utf8'));
  });

  it('está en la versión 1.54.0', () => {
    expect(manifiesto.version).toBe('1.54.0');
  });

  it('declara PERMISOS_AUD con alcance mínimo SUCURSAL; exportar es sensible (TR-RN-009)', () => {
    const permisos = manifiesto.permisos.filter((permiso) => permiso.codigo.startsWith('plat.auditoria.'));
    expect(permisos.map((permiso) => [permiso.codigo, permiso.alcance_minimo, permiso.sensible])).toEqual([
      [PERMISOS_AUD.consultar, 'SUCURSAL', false],
      [PERMISOS_AUD.exportar, 'SUCURSAL', true],
    ]);
  });

  it('PLAT_AUDITOR lleva los dos y el contexto de sesión; PLAT_PROPIETARIO, todos los de PERMISOS_AUD', () => {
    expect([...permisosDe('PLAT_AUDITOR')].sort()).toEqual([PERMISOS_AUD.consultar, PERMISOS_AUD.exportar, 'plat.sesion.contexto']);
    expect(permisosDe('PLAT_PROPIETARIO')).toEqual(expect.arrayContaining(Object.values(PERMISOS_AUD)));
  });

  it('spec 63: plat.incidente.gestionar es TENANT y sensible, y solo PLAT_PROPIETARIO lo trae (la API exige además operador)', () => {
    const incidentes = manifiesto.permisos.filter((permiso) => permiso.codigo.startsWith('plat.incidente.'));
    expect(incidentes.map((permiso) => [permiso.codigo, permiso.alcance_minimo, permiso.sensible])).toEqual([[PERMISOS_AUD.gestionarIncidentes, 'TENANT', true]]);
    expect(manifiesto.roles_predefinidos.filter((rol) => rol.permisos.includes(PERMISOS_AUD.gestionarIncidentes)).map((rol) => rol.codigo)).toEqual([
      'PLAT_PROPIETARIO',
    ]);
  });

  it('spec 66: la opción plat.consola.incidentes cuelga de la consola con plat.incidente.gestionar', () => {
    const opciones = (manifiesto.opciones as unknown as Record<string, unknown>[]).filter((opcion) => opcion['codigo'] === 'plat.consola.incidentes');
    expect(opciones).toEqual([
      {
        codigo: 'plat.consola.incidentes',
        modulo: 'consola',
        padre: 'plat.consola',
        nombre: 'Incidentes de datos',
        ruta: '/consola/incidentes',
        icono: 'gpp_maybe',
        orden: 7,
        permisos: [PERMISOS_AUD.gestionarIncidentes],
      },
    ]);
  });

  it('specs 64 y 68: plat.arco.registrar, plat.arco.atender y plat.arco.cancelar son TENANT y sensibles; los traen PLAT_RESPONSABLE_DATOS y PLAT_PROPIETARIO', () => {
    const arco = manifiesto.permisos.filter((permiso) => permiso.codigo.startsWith('plat.arco.'));
    expect(arco.map((permiso) => [permiso.codigo, permiso.alcance_minimo, permiso.sensible])).toEqual([
      [PERMISOS_AUD.registrarArco, 'TENANT', true],
      [PERMISOS_AUD.atenderArco, 'TENANT', true],
      [PERMISOS_AUD.cancelarArco, 'TENANT', true],
    ]);
    expect([...permisosDe('PLAT_RESPONSABLE_DATOS')].sort()).toEqual([
      'plat.archivo.descargar',
      'plat.archivo.subir',
      PERMISOS_AUD.atenderArco,
      PERMISOS_AUD.cancelarArco,
      PERMISOS_AUD.registrarArco,
      'plat.sesion.contexto',
    ]);
    expect(manifiesto.roles_predefinidos.filter((rol) => rol.permisos.includes(PERMISOS_AUD.registrarArco)).map((rol) => rol.codigo).sort()).toEqual([
      'PLAT_PROPIETARIO',
      'PLAT_RESPONSABLE_DATOS',
    ]);
    expect(manifiesto.roles_predefinidos.filter((rol) => rol.permisos.includes(PERMISOS_AUD.cancelarArco)).map((rol) => rol.codigo).sort()).toEqual([
      'PLAT_PROPIETARIO',
      'PLAT_RESPONSABLE_DATOS',
    ]);
  });

  it('spec 67: la opción «Seguridad > Solicitudes ARCO» abre /admin/arco con plat.arco.atender', () => {
    const opciones = (manifiesto.opciones as unknown as Record<string, unknown>[]).filter((opcion) => opcion['codigo'] === 'plat.seguridad.arco');
    expect(opciones).toEqual([
      {
        codigo: 'plat.seguridad.arco',
        modulo: 'seguridad',
        padre: 'plat.seguridad',
        nombre: 'Solicitudes ARCO',
        ruta: '/admin/arco',
        icono: 'privacy_tip',
        orden: 8,
        permisos: [PERMISOS_AUD.atenderArco],
      },
    ]);
  });

  it('spec 64: los plazos ARCO son parámetros TENANT no editables, 20 días hábiles para acceso y 10 para los demás (TR-RN-029)', () => {
    const plazos = manifiesto.parametros.filter((parametro) => parametro.codigo.startsWith('plat.arco.'));
    expect(plazos.map((parametro) => [parametro.codigo, parametro.tipo, parametro.valor_defecto, parametro.alcance_maximo, parametro.editable])).toEqual([
      ['plat.arco.dias_acceso', 'NUMERO', 20, 'TENANT', false],
      ['plat.arco.dias_otros', 'NUMERO', 10, 'TENANT', false],
    ]);
  });

  it('«Seguridad > Auditoría» abre /admin/auditoria con plat.auditoria.consultar (spec 20c)', () => {
    expect(manifiesto.opciones.filter((opcion) => opcion.permisos.some((permiso) => permiso.startsWith('plat.auditoria.')))).toEqual([
      {
        codigo: 'plat.seguridad.auditoria',
        modulo: 'seguridad',
        padre: 'plat.seguridad',
        nombre: 'Auditoría',
        ruta: '/admin/auditoria',
        icono: 'fact_check',
        orden: 7,
        permisos: [PERMISOS_AUD.consultar],
      },
    ]);
  });
});
