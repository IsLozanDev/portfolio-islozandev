import { readFile } from 'node:fs/promises';
import { PERMISOS_ORG } from '../src/domain/permisos-org.js';

// El manifiesto PLAT vive en seguridad (lo aplica su CLI); aquí se lee como archivo, no se importa.
const RUTA_MANIFIESTO = new URL('../../seguridad/manifiesto/plat.manifiesto.json', import.meta.url);
const ROLES_ADMIN = ['PLAT_ADMIN_SEGURIDAD', 'PLAT_ADMIN_CONFIGURACION', 'PLAT_ADMIN_EVENTOS'];
const PERMISOS_ORGANIZACION = [PERMISOS_ORG.organizacionConsultar, PERMISOS_ORG.empresaCrear, PERMISOS_ORG.sucursalGestionar, PERMISOS_ORG.unidadGestionar];
const PERMISOS_TENANTS = [PERMISOS_ORG.tenantCrear, PERMISOS_ORG.tenantConsultar, PERMISOS_ORG.tenantCambiarEstado];

interface Manifiesto {
  version: string;
  modulos: { codigo: string; orden: number }[];
  opciones: { codigo: string; modulo: string; padre: string | null; ruta?: string; permisos: string[] }[];
  permisos: { codigo: string; alcance_minimo: string; sensible: boolean }[];
  roles_predefinidos: { codigo: string; permisos: string[] }[];
  parametros: { codigo: string; tipo: string; valor_defecto: unknown; alcance_maximo: string }[];
}

describe('Manifiesto PLAT 1.27.0: parte de org (specs 12 y 17a)', () => {
  let manifiesto: Manifiesto;
  const permisosDe = (codigo: string) => manifiesto.roles_predefinidos.find((rol) => rol.codigo === codigo)?.permisos ?? [];
  const permiso = (codigo: string) => manifiesto.permisos.find((declarado) => declarado.codigo === codigo);

  beforeAll(async () => {
    manifiesto = JSON.parse(await readFile(RUTA_MANIFIESTO, 'utf8'));
  });

  it('declara los permisos de org con su alcance; crear y cambiar estado de tenants son sensibles', () => {
    expect(manifiesto.version).toBe('1.56.0');
    const declarados = [...PERMISOS_TENANTS, ...PERMISOS_ORGANIZACION].map((codigo) => [codigo, permiso(codigo)?.alcance_minimo, permiso(codigo)?.sensible]);
    expect(declarados).toEqual([
      ['plat.tenant.crear', 'TENANT', true],
      ['plat.tenant.consultar', 'TENANT', false],
      ['plat.tenant.cambiar_estado', 'TENANT', true],
      ['plat.organizacion.consultar', 'SUCURSAL', false],
      ['plat.empresa.crear', 'TENANT', false],
      ['plat.sucursal.gestionar', 'EMPRESA', false],
      ['plat.unidad.gestionar', 'SUCURSAL', false],
    ]);
  });

  it('plat.suscripcion.gestionar no se declara: TR-RF-005 no tiene endpoint', () => {
    expect(permiso(PERMISOS_ORG.suscripcionGestionar)).toBeUndefined();
  });

  it('PLAT_ADMIN_TENANTS trae los tres permisos de tenants, plat.sesion.contexto y la consola de identidad (spec 29)', () => {
    const consolaIdentidad = ['plat.identidad.cuota_gestionar', 'plat.identidad.proveedor'];
    expect([...permisosDe('PLAT_ADMIN_TENANTS')].sort()).toEqual([...PERMISOS_TENANTS, 'plat.sesion.contexto', ...consolaIdentidad].sort());
  });

  it('PLAT_PROPIETARIO junta los tres administradores, los permisos de organización y autorizar soporte, sin ninguno de tenants', () => {
    // plat.soporte.autorizar es del cliente (spec 18): solo lo tiene el propietario. Los dos sensibles de
    // catálogos también (spec 19a), y el de importar tablas oficiales (spec 19b); solo sirven en el tenant operador.
    // También lo del auditor de datos personales (spec 20b), el padrón RUC del registro de empresa (spec 28b)
    // y ver la cuota propia de consultas de identidad (spec 29). El emisor electrónico lo comparte con
    // PLAT_ENCARGADO_FACTURACION (spec 49), igual que la representación impresa (spec 53) y las notas de crédito
    // (spec 58b); emitir comprobantes es solo suyo (spec 51), igual que las notas de débito (spec 54) y reenviar el
    // comprobante al adquirente (spec 59). Las plantillas de
    // notificación son solo suyas (spec 43). Subir y ver archivos, para el logo de la empresa (spec 17d). El sitio público, solo suyo (spec 83). Los incidentes de datos, solo suyos (spec 63). Las solicitudes ARCO las comparte con PLAT_RESPONSABLE_DATOS (spec 64).
    // Personas, desde 1.47.0: el propietario ve y gestiona las personas de su tenant.
    const soloPropietario = [
      'plat.soporte.autorizar',
      'plat.catalogo.gestionar',
      'plat.catalogo.item_gestionar',
      'plat.catalogo.importar',
      'plat.identidad.validar',
      'plat.identidad.consultar',
      'plat.identidad.cuota',
      'plat.fe.configurar',
      'plat.fe.consultar',
      'plat.fe.emitir',
      'plat.fe.pdf',
      'plat.fe.nota_credito',
      'plat.fe.nota_debito',
      'plat.fe.entregar',
      'plat.fe.baja',
      'plat.fe.monitorear',
      'plat.fe.reenviar',
      'plat.fe.exportar',
      'plat.fe.registro_ventas',
      'plat.plantilla_notificacion.consultar',
      'plat.plantilla_notificacion.gestionar',
      'plat.archivo.subir',
      'plat.archivo.descargar',
      'plat.reporte.ejecutar',
      'plat.reporte.comprobantes_emitidos',
      'plat.sitio.consultar',
      'plat.sitio.configurar',
      'plat.pagina.consultar',
      'plat.pagina.editar',
      'plat.incidente.gestionar',
      'plat.arco.registrar',
      'plat.arco.atender',
      'plat.arco.cancelar',
      'plat.persona.leer',
      'plat.persona.registrar',
      'plat.persona.rol',
      'plat.persona.editar',
      'plat.persona.consentimiento',
      'plat.persona.texto_finalidad',
      'plat.persona.fusionar',
      'plat.edge.enrolar',
    ];
    const esperados = new Set([...ROLES_ADMIN.flatMap(permisosDe), ...permisosDe('PLAT_AUDITOR'), ...PERMISOS_ORGANIZACION, ...soloPropietario]);
    expect(new Set(permisosDe('PLAT_PROPIETARIO'))).toEqual(esperados);
    expect(permisosDe('PLAT_PROPIETARIO').filter((codigo) => codigo.startsWith('plat.tenant.') || codigo.startsWith('plat.suscripcion.'))).toEqual([]);
  });

  it('PLAT_ADMIN_SEGURIDAD puede leer la organización para el selector de alcance (16a)', () => {
    expect(permisosDe('PLAT_ADMIN_SEGURIDAD')).toContain(PERMISOS_ORG.organizacionConsultar);
  });

  it('declara los módulos organizacion y consola con sus opciones de menú', () => {
    expect(manifiesto.modulos.filter((modulo) => ['organizacion', 'consola'].includes(modulo.codigo))).toEqual([
      { codigo: 'organizacion', nombre: 'Organización', orden: 3 },
      // Sitio web (spec 83b) la pasó de 5 a 6.
      { codigo: 'consola', nombre: 'Consola', orden: 6 },
    ]);
    const opciones = manifiesto.opciones.filter((opcion) => ['organizacion', 'consola'].includes(opcion.modulo)).map(({ codigo, padre, ruta, permisos }) => [codigo, padre, ruta, permisos]);
    expect(opciones).toEqual([
      ['plat.organizacion', null, undefined, []],
      ['plat.organizacion.empresas', 'plat.organizacion', '/admin/empresas', ['plat.organizacion.consultar']],
      ['plat.organizacion.sucursales', 'plat.organizacion', '/admin/sucursales', ['plat.organizacion.consultar']],
      ['plat.organizacion.unidades', 'plat.organizacion', '/admin/unidades', ['plat.organizacion.consultar']],
      // De personas (spec 38): vive en Organización, pero su permiso no es de org.
      ['plat.organizacion.personas', 'plat.organizacion', '/admin/personas', ['plat.persona.leer']],
      // Spec 132: los agentes locales son de edge.
      ['plat.organizacion.agentes', 'plat.organizacion', '/admin/agentes', ['plat.edge.enrolar']],
      ['plat.consola', null, undefined, []],
      ['plat.consola.tenants', 'plat.consola', '/consola/tenants', ['plat.tenant.consultar']],
      // De seguridad (spec 18): vive en el módulo Consola, pero su permiso no es de org.
      ['plat.consola.soporte', 'plat.consola', '/consola/soporte', ['plat.soporte.solicitar']],
      // De catálogos (spec 19d), con item_gestionar para que no la vea quien solo tiene leer.
      ['plat.consola.catalogos', 'plat.consola', '/consola/catalogos', ['plat.catalogo.item_gestionar']],
      // De feriados (spec 19e), con el mismo permiso que Catálogos.
      ['plat.consola.feriados', 'plat.consola', '/consola/feriados', ['plat.catalogo.item_gestionar']],
      // De identidad (spec 30): cada pantalla con su permiso.
      ['plat.consola.identidad_cuotas', 'plat.consola', '/consola/identidad/cuotas', ['plat.identidad.cuota_gestionar']],
      ['plat.consola.identidad_proveedores', 'plat.consola', '/consola/identidad/proveedores', ['plat.identidad.proveedor']],
      // De auditoría (spec 66): incidentes de datos, solo para el operador.
      ['plat.consola.incidentes', 'plat.consola', '/consola/incidentes', ['plat.incidente.gestionar']],
    ]);
  });

  it('declara dias_gracia (5) y dias_prueba (15) como NUMERO a nivel TENANT', () => {
    const deSuscripcion = manifiesto.parametros.filter((parametro) => parametro.codigo.startsWith('plat.suscripcion.'));
    expect(deSuscripcion.map(({ codigo, tipo, valor_defecto, alcance_maximo }) => [codigo, tipo, valor_defecto, alcance_maximo])).toEqual([
      ['plat.suscripcion.dias_gracia', 'NUMERO', 5, 'TENANT'],
      ['plat.suscripcion.dias_prueba', 'NUMERO', 15, 'TENANT'],
    ]);
  });
});
