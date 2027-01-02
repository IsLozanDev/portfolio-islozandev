import { readFile } from 'node:fs/promises';
import { DIAS_AVISO_MAXIMO, DIAS_AVISO_MINIMO } from '../src/domain/aviso-certificado.js';
import { PLAZO_BAJA_DIAS_POR_DEFECTO } from '../src/domain/baja/solicitud-baja.js';
import {
  PARAMETRO_DIAS_AVISO_CERTIFICADO,
  PARAMETRO_PLAZO_BAJA_DIAS,
  PARAMETRO_PLAZO_ENVIO_DIAS,
  PARAMETRO_RESUMEN_HORA,
  PARAMETRO_UMBRAL_BOLETA,
  PERMISOS_FE,
} from '../src/domain/permisos-fe.js';
import { HORA_RESUMEN_POR_DEFECTO } from '../src/domain/resumen/hora-resumen.js';
import { PLAZO_ENVIO_DIAS_POR_DEFECTO } from '../src/domain/reintento/plazo-envio.js';

const RUTA_MANIFIESTO = new URL('../../seguridad/manifiesto/plat.manifiesto.json', import.meta.url);

describe('Manifiesto PLAT 1.56.0: parte de fe (specs 49, 51, 62, 53, 54, 59, 56, 55, 57, 58, 58b y 119)', () => {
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

  it('está en la versión 1.56.0; sensibles plat.fe.configurar, plat.fe.nota_credito, plat.fe.baja, plat.fe.exportar y plat.fe.registro_ventas; los del monitor con alcance SUCURSAL', () => {
    expect(manifiesto.version).toBe('1.56.0');
    const deFe = manifiesto.permisos.filter((permiso) => esDeFe(permiso.codigo));
    expect(deFe.map((permiso) => [permiso.codigo, permiso.descripcion, permiso.alcance_minimo, permiso.sensible])).toEqual([
      [PERMISOS_FE.configurar, 'Configurar el emisor electrónico', 'TENANT', true],
      [PERMISOS_FE.consultar, 'Ver el emisor electrónico', 'TENANT', false],
      [PERMISOS_FE.emitir, 'Emitir comprobantes electrónicos (TR-RF-053 y TR-RF-054)', 'TENANT', false],
      [PERMISOS_FE.pdf, 'Obtener la representación impresa de un comprobante (TR-RF-061)', 'TENANT', false],
      [PERMISOS_FE.notaCredito, 'Emitir notas de crédito electrónicas (TR-RF-055)', 'TENANT', true],
      [PERMISOS_FE.notaDebito, 'Emitir notas de débito electrónicas (TR-RF-056)', 'TENANT', false],
      [PERMISOS_FE.entregar, 'Reenviar el comprobante aceptado al correo del adquirente (TR-RF-062)', 'TENANT', false],
      [PERMISOS_FE.baja, 'Dar de baja un comprobante electrónico aceptado (TR-RF-058)', 'TENANT', true],
      [PERMISOS_FE.monitorear, 'Ver el monitor de comprobantes electrónicos y descargar su XML y CDR (TR-RF-063)', 'SUCURSAL', false],
      [PERMISOS_FE.reenviar, 'Reenviar a SUNAT un comprobante pendiente de envío (TR-RF-063)', 'SUCURSAL', false],
      [PERMISOS_FE.exportar, 'Exportar el monitor de comprobantes electrónicos a Excel (TR-RF-063)', 'SUCURSAL', true],
      [PERMISOS_FE.registroVentas, 'Exportar el registro de ventas electrónico en TXT de SIRE o Excel (TR-RF-064)', 'TENANT', true],
    ]);
  });

  it('PLAT_PROPIETARIO tiene los doce (las notas, spec 54, plat.fe.entregar, spec 59, plat.fe.baja, spec 55, los del monitor, spec 57, y el registro de ventas, spec 119); PLAT_ENCARGADO_FACTURACION configura, consulta, imprime (spec 53), opera el monitor (spec 57), exporta el registro de ventas (spec 119), emite notas de crédito desde él (spec 58b) y lee PROVEEDOR_FE (spec 62); PLAT_CAJA emite, consulta, imprime y entrega (spec SP-03); PLAT_SUPERVISOR_CAJA además emite notas de crédito (spec SP-19); ningún otro rol', () => {
    expect(permisosDe('PLAT_PROPIETARIO').filter(esDeFe)).toEqual(Object.values(PERMISOS_FE));
    expect(permisosDe('PLAT_ENCARGADO_FACTURACION')).toEqual([
      PERMISOS_FE.configurar,
      PERMISOS_FE.consultar,
      PERMISOS_FE.pdf,
      PERMISOS_FE.monitorear,
      PERMISOS_FE.reenviar,
      PERMISOS_FE.exportar,
      PERMISOS_FE.registroVentas,
      PERMISOS_FE.notaCredito,
      'plat.sesion.contexto',
      'plat.catalogo.leer',
    ]);
    expect(permisosDe('PLAT_CAJA').filter(esDeFe)).toEqual([PERMISOS_FE.emitir, PERMISOS_FE.consultar, PERMISOS_FE.pdf, PERMISOS_FE.entregar]);
    expect(permisosDe('PLAT_SUPERVISOR_CAJA').filter(esDeFe)).toEqual([...permisosDe('PLAT_CAJA').filter(esDeFe), PERMISOS_FE.notaCredito]);
    const conFacturacion = ['PLAT_ENCARGADO_FACTURACION', 'PLAT_PROPIETARIO', 'PLAT_CAJA', 'PLAT_SUPERVISOR_CAJA'];
    const otros = manifiesto.roles_predefinidos.filter((rol) => !conFacturacion.includes(rol.codigo));
    expect(otros.flatMap((rol) => rol.permisos).filter(esDeFe)).toEqual([]);
  });

  it('spec 62: módulo facturacion antes de consola, con «Facturación > Emisor electrónico» solo con plat.fe.consultar; spec 58: «Monitor de comprobantes» con plat.fe.monitorear', () => {
    // Entre facturacion y consola va contenidos (spec 83b).
    expect(manifiesto.modulos.map((modulo) => [modulo.codigo, modulo.orden]).slice(-3)).toEqual([
      ['facturacion', 4],
      ['contenidos', 5],
      ['consola', 6],
    ]);
    const deFacturacion = manifiesto.opciones.filter((opcion) => opcion.modulo === 'facturacion');
    expect(deFacturacion.map(({ codigo, padre, nombre, ruta, permisos }) => [codigo, padre, nombre, ruta, permisos])).toEqual([
      ['plat.facturacion', null, 'Facturación', undefined, []],
      ['plat.facturacion.emisores', 'plat.facturacion', 'Emisor electrónico', '/admin/fe/emisores', [PERMISOS_FE.consultar]],
      ['plat.facturacion.monitor', 'plat.facturacion', 'Monitor de comprobantes', '/admin/fe/monitor', [PERMISOS_FE.monitorear]],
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

  it('spec 55: plat.fe.resumen_hora, texto HH:mm de Lima, 23:00 por defecto y configurable hasta la empresa', () => {
    expect(parametro(PARAMETRO_RESUMEN_HORA)).toMatchObject({
      tipo: 'TEXTO',
      valor_defecto: HORA_RESUMEN_POR_DEFECTO,
      alcance_maximo: 'EMPRESA',
      esquema: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
    });
  });

  it('spec 55: plat.fe.plazo_baja_dias, entero de 1 a 7, 7 por defecto y configurable hasta la empresa', () => {
    expect(parametro(PARAMETRO_PLAZO_BAJA_DIAS)).toMatchObject({
      tipo: 'NUMERO',
      valor_defecto: PLAZO_BAJA_DIAS_POR_DEFECTO,
      alcance_maximo: 'EMPRESA',
      esquema: { type: 'integer', minimum: 1, maximum: 7 },
    });
  });
});
