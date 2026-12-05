import { readFile } from 'node:fs/promises';
import { DIAS_AVISO_MAXIMO, DIAS_AVISO_MINIMO } from '../src/domain/aviso-certificado.js';
import { PARAMETRO_DIAS_AVISO_CERTIFICADO, PARAMETRO_PLAZO_ENVIO_DIAS, PARAMETRO_UMBRAL_BOLETA, PERMISOS_FE } from '../src/domain/permisos-fe.js';
import { PLAZO_ENVIO_DIAS_POR_DEFECTO } from '../src/domain/reintento/plazo-envio.js';

const RUTA_MANIFIESTO = new URL('../../seguridad/manifiesto/plat.manifiesto.json', import.meta.url);

describe('Manifiesto PLAT 1.36.0: parte de fe (specs 49, 51, 62, 53, 54, 59 y 56)', () => {
  interface Manifiesto {
    version: string;
    permisos: { codigo: string; descripcion: string; alcance_minimo: string; sensible: boolean }[];
    modulos: { codigo: string; orden: number }[];
    opciones: { codigo: string; modulo: string; padre: string | null; nombre: string; ruta?: string; permisos: string[] }[];
    roles_predefinidos: { codigo: string; nombre: string; permisos: string[] }[];
    parametros: { codigo: string; tipo: string; valor_defecto: unknown; alcance_maximo: string; esquema?: object }[];
  }
  let manifiesto: Manifiesto;
  const esDeFe = (codigo: string) => codigo.startsWith('plat.fe.');
  const permisosDe = (rol: string) => manifiesto.roles_predefinidos.find((candidato) => candidato.codigo === rol)?.permisos ?? [];
  const parametro = (codigo: string) => manifiesto.parametros.find((candidato) => candidato.codigo === codigo);

  beforeAll(async () => {
    manifiesto = JSON.parse(await readFile(RUTA_MANIFIESTO, 'utf8'));
  });

  it('está en la versión 1.36.0; solo plat.fe.configurar y plat.fe.nota_credito son sensibles, los siete con alcance TENANT', () => {
    expect(manifiesto.version).toBe('1.36.0');
    const deFe = manifiesto.permisos.filter((permiso) => esDeFe(permiso.codigo));
    expect(deFe.map((permiso) => [permiso.codigo, permiso.descripcion, permiso.alcance_minimo, permiso.sensible])).toEqual([
      [PERMISOS_FE.configurar, 'Configurar el emisor electrónico', 'TENANT', true],
      [PERMISOS_FE.consultar, 'Ver el emisor electrónico', 'TENANT', false],
      [PERMISOS_FE.emitir, 'Emitir comprobantes electrónicos (TR-RF-053 y TR-RF-054)', 'TENANT', false],
      [PERMISOS_FE.pdf, 'Obtener la representación impresa de un comprobante (TR-RF-061)', 'TENANT', false],
      [PERMISOS_FE.notaCredito, 'Emitir notas de crédito electrónicas (TR-RF-055)', 'TENANT', true],
      [PERMISOS_FE.notaDebito, 'Emitir notas de débito electrónicas (TR-RF-056)', 'TENANT', false],
      [PERMISOS_FE.entregar, 'Reenviar el comprobante aceptado al correo del adquirente (TR-RF-062)', 'TENANT', false],
    ]);
  });

  it('PLAT_PROPIETARIO tiene los siete (las notas, spec 54, y plat.fe.entregar, spec 59, solo él); PLAT_ENCARGADO_FACTURACION configura, consulta, imprime (spec 53) y lee PROVEEDOR_FE (spec 62); ningún otro rol', () => {
    expect(permisosDe('PLAT_PROPIETARIO').filter(esDeFe)).toEqual(Object.values(PERMISOS_FE));
    expect(permisosDe('PLAT_ENCARGADO_FACTURACION')).toEqual([
      PERMISOS_FE.configurar,
      PERMISOS_FE.consultar,
      PERMISOS_FE.pdf,
      'plat.sesion.contexto',
      'plat.catalogo.leer',
    ]);
    const otros = manifiesto.roles_predefinidos.filter((rol) => !['PLAT_ENCARGADO_FACTURACION', 'PLAT_PROPIETARIO'].includes(rol.codigo));
    expect(otros.flatMap((rol) => rol.permisos).filter(esDeFe)).toEqual([]);
  });

  it('spec 62: módulo facturacion antes de consola, con «Facturación > Emisor electrónico» solo con plat.fe.consultar', () => {
    expect(manifiesto.modulos.map((modulo) => [modulo.codigo, modulo.orden]).slice(-2)).toEqual([
      ['facturacion', 4],
      ['consola', 5],
    ]);
    const deFacturacion = manifiesto.opciones.filter((opcion) => opcion.modulo === 'facturacion');
    expect(deFacturacion.map(({ codigo, padre, nombre, ruta, permisos }) => [codigo, padre, nombre, ruta, permisos])).toEqual([
      ['plat.facturacion', null, 'Facturación', undefined, []],
      ['plat.facturacion.emisores', 'plat.facturacion', 'Emisor electrónico', '/admin/fe/emisores', [PERMISOS_FE.consultar]],
    ]);
    const otrasConFe = manifiesto.opciones.filter((opcion) => opcion.modulo !== 'facturacion' && opcion.permisos.some(esDeFe));
    expect(otrasConFe).toEqual([]);
  });

  it('plat.fe.dias_aviso_certificado: número entero de 1 a 90, 30 por defecto y editable por tenant', () => {
    expect(parametro(PARAMETRO_DIAS_AVISO_CERTIFICADO)).toMatchObject({
      tipo: 'NUMERO',
      valor_defecto: 30,
      alcance_maximo: 'TENANT',
      esquema: { type: 'integer', minimum: DIAS_AVISO_MINIMO, maximum: DIAS_AVISO_MAXIMO },
    });
  });

  it('plat.fe.boleta_monto_identificacion: número no negativo, 700.00 por defecto y configurable hasta la empresa (TR-RN-018)', () => {
    expect(parametro(PARAMETRO_UMBRAL_BOLETA)).toMatchObject({
      tipo: 'NUMERO',
      valor_defecto: 700,
      alcance_maximo: 'EMPRESA',
      esquema: { type: 'number', minimum: 0 },
    });
  });

  it('plat.fe.plazo_envio_dias: entero de 1 a 30, 3 por defecto y configurable hasta la empresa (spec 56)', () => {
    expect(parametro(PARAMETRO_PLAZO_ENVIO_DIAS)).toMatchObject({
      tipo: 'NUMERO',
      valor_defecto: PLAZO_ENVIO_DIAS_POR_DEFECTO,
      alcance_maximo: 'EMPRESA',
      esquema: { type: 'integer', minimum: 1, maximum: 30 },
    });
  });
});
