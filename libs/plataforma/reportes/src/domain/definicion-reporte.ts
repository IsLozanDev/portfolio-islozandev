import { createHash } from 'node:crypto';
import { leerColumna, type ColumnaReporte } from './columna-reporte.js';
import { DefinicionReporteInvalidaError } from './errores.js';
import { leerFiltro, type FiltroReporte } from './filtro-reporte.js';
import {
  esObjeto,
  exigirUnicos,
  IDENTIFICADOR,
  leerBooleano,
  leerIdentificador,
  leerLista,
  leerTexto,
  leerUnoDe,
  LONGITUD_MAXIMA_ETIQUETA,
  type Detalles,
} from './lectura-json.js';

export const ALCANCES_REPORTE = ['SUCURSAL', 'TENANT'] as const;
export type AlcanceReporte = (typeof ALCANCES_REPORTE)[number];

/** Se guardan para el spec 81, que exporta. */
export const FORMATOS_REPORTE = ['XLSX', 'CSV', 'PDF'] as const;
export type FormatoReporte = (typeof FORMATOS_REPORTE)[number];

export const DIRECCIONES_ORDEN = ['ASC', 'DESC'] as const;
export type DireccionOrden = (typeof DIRECCIONES_ORDEN)[number];

export interface OrdenReporte {
  columna: string;
  direccion: DireccionOrden;
}

const LONGITUD_MAXIMA_CODIGO = 80;
const LONGITUD_MAXIMA_DESCRIPCION = 300;
const LONGITUD_MAXIMA_VISTA = 130;
const FORMATO_CODIGO = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const PREFIJO_ESQUEMA_VISTA = 'rep_';

export interface DatosDefinicionReporte {
  codigo: string;
  productoCodigo: string;
  nombre: string;
  descripcion: string | null;
  /** `rep_<producto>.<vista>`. */
  vista: string;
  alcance: AlcanceReporte;
  permiso: string;
  datosPersonales: boolean;
  formatos: FormatoReporte[];
  filtros: FiltroReporte[];
  columnas: ColumnaReporte[];
  /** Obligatorio: la paginación es estable solo con un orden total declarado. */
  orden: OrdenReporte[];
}

export interface ContextoManifiesto {
  productoCodigo: string;
  /** Códigos de `permisos` del mismo manifiesto. */
  permisosDeclarados: ReadonlySet<string>;
}

/** Definición de reporte declarada en el manifiesto de un producto (TR-RF-096), validada y con su huella. */
export class DefinicionReporte implements DatosDefinicionReporte {
  readonly codigo: string;
  readonly productoCodigo: string;
  readonly nombre: string;
  readonly descripcion: string | null;
  readonly vista: string;
  readonly alcance: AlcanceReporte;
  readonly permiso: string;
  readonly datosPersonales: boolean;
  readonly formatos: FormatoReporte[];
  readonly filtros: FiltroReporte[];
  readonly columnas: ColumnaReporte[];
  readonly orden: OrdenReporte[];
  /** SHA-256 de la definición canónica: misma huella, nada que actualizar (TR-RNF-120). */
  readonly huella: string;

  private constructor(datos: DatosDefinicionReporte) {
    this.codigo = datos.codigo;
    this.productoCodigo = datos.productoCodigo;
    this.nombre = datos.nombre;
    this.descripcion = datos.descripcion;
    this.vista = datos.vista;
    this.alcance = datos.alcance;
    this.permiso = datos.permiso;
    this.datosPersonales = datos.datosPersonales;
    this.formatos = datos.formatos;
    this.filtros = datos.filtros;
    this.columnas = datos.columnas;
    this.orden = datos.orden;
    this.huella = huellaDe(datos);
  }

  /** Una entrada de `reportes` del manifiesto. DefinicionReporteInvalidaError con todos los problemas, cada uno con su ruta. */
  static crear(entrada: unknown, contexto: ContextoManifiesto, ruta = 'reportes'): DefinicionReporte {
    const detalles: Detalles = [];
    const datos = leerDefinicion(entrada, contexto, ruta, detalles);
    if (datos === null || detalles.length > 0) throw new DefinicionReporteInvalidaError(detalles);
    return new DefinicionReporte(datos);
  }

  /** Desde lo guardado, que ya pasó por `crear`. */
  static reconstituir(datos: DatosDefinicionReporte): DefinicionReporte {
    return new DefinicionReporte(datos);
  }

  /** Columnas de la vista que la definición usa: las mostradas, las de los filtros y las del orden. */
  columnasUsadas(): string[] {
    return [...new Set([...this.columnas.map((columna) => columna.nombre), ...this.filtros.map((filtro) => filtro.nombre), ...this.orden.map((orden) => orden.columna)])];
  }
}

function leerDefinicion(entrada: unknown, contexto: ContextoManifiesto, ruta: string, detalles: Detalles): DatosDefinicionReporte | null {
  if (!esObjeto(entrada)) {
    detalles.push(`${ruta}: debe ser un objeto`);
    return null;
  }
  const producto = contexto.productoCodigo.toLowerCase();
  const datos: DatosDefinicionReporte = {
    codigo: leerCodigo(entrada.codigo, producto, `${ruta}.codigo`, detalles),
    productoCodigo: contexto.productoCodigo,
    nombre: leerTexto(entrada.nombre, `${ruta}.nombre`, LONGITUD_MAXIMA_ETIQUETA, detalles),
    descripcion: entrada.descripcion === undefined ? null : leerTexto(entrada.descripcion, `${ruta}.descripcion`, LONGITUD_MAXIMA_DESCRIPCION, detalles),
    vista: leerVista(entrada.vista, producto, `${ruta}.vista`, detalles),
    alcance: leerUnoDe(entrada.alcance, ALCANCES_REPORTE, `${ruta}.alcance`, detalles),
    permiso: leerPermiso(entrada.permiso, contexto.permisosDeclarados, `${ruta}.permiso`, detalles),
    datosPersonales: leerBooleano(entrada.datos_personales, `${ruta}.datos_personales`, detalles),
    formatos: leerFormatos(entrada.formatos, `${ruta}.formatos`, detalles),
    filtros: leerLista(entrada.filtros, `${ruta}.filtros`, detalles, (filtro, rutaFiltro) => leerFiltro(filtro, rutaFiltro, detalles)),
    columnas: leerLista(entrada.columnas, `${ruta}.columnas`, detalles, (columna, rutaColumna) => leerColumna(columna, rutaColumna, detalles), true),
    orden: leerLista(entrada.orden, `${ruta}.orden`, detalles, (orden, rutaOrden) => leerOrden(orden, rutaOrden, detalles), true),
  };
  exigirUnicos(datos.filtros.map((filtro) => filtro.nombre), `${ruta}.filtros`, detalles);
  exigirUnicos(datos.columnas.map((columna) => columna.nombre), `${ruta}.columnas`, detalles);
  exigirUnicos(datos.orden.map((orden) => orden.columna), `${ruta}.orden`, detalles);
  return datos;
}

/** `producto.nombre`, del producto del manifiesto. */
function leerCodigo(valor: unknown, producto: string, ruta: string, detalles: Detalles): string {
  const codigo = leerTexto(valor, ruta, LONGITUD_MAXIMA_CODIGO, detalles);
  if (codigo === '') return codigo;
  if (!FORMATO_CODIGO.test(codigo)) detalles.push(`${ruta}: ${codigo} debe tener el formato producto.nombre, en minúsculas`);
  else if (!codigo.startsWith(`${producto}.`)) detalles.push(`${ruta}: ${codigo} no es del producto ${producto.toUpperCase()}`);
  return codigo;
}

/** `esquema.vista` con el esquema `rep_<producto>`: cada producto solo declara sus propias vistas. */
function leerVista(valor: unknown, producto: string, ruta: string, detalles: Detalles): string {
  const vista = leerTexto(valor, ruta, LONGITUD_MAXIMA_VISTA, detalles);
  if (vista === '') return vista;
  const partes = vista.split('.');
  const [esquema, nombre] = partes;
  const esquemaEsperado = `${PREFIJO_ESQUEMA_VISTA}${producto}`;
  if (partes.length !== 2 || !IDENTIFICADOR.test(nombre)) detalles.push(`${ruta}: ${vista} debe tener el formato esquema.vista, en minúsculas`);
  else if (esquema !== esquemaEsperado) detalles.push(`${ruta}: ${vista} debe estar en el esquema ${esquemaEsperado}`);
  return vista;
}

function leerPermiso(valor: unknown, declarados: ReadonlySet<string>, ruta: string, detalles: Detalles): string {
  const permiso = leerTexto(valor, ruta, LONGITUD_MAXIMA_CODIGO, detalles);
  if (permiso !== '' && !declarados.has(permiso)) detalles.push(`${ruta}: ${permiso} no está declarado en los permisos del manifiesto`);
  return permiso;
}

function leerFormatos(valor: unknown, ruta: string, detalles: Detalles): FormatoReporte[] {
  const formatos = Array.isArray(valor) ? valor : [];
  const validos = formatos.length > 0 && formatos.every((formato) => FORMATOS_REPORTE.includes(formato as FormatoReporte));
  if (validos && new Set(formatos).size === formatos.length) return formatos as FormatoReporte[];
  detalles.push(`${ruta}: debe ser una lista sin repetir de ${FORMATOS_REPORTE.join(', ')}`);
  return [];
}

function leerOrden(entrada: Record<string, unknown>, ruta: string, detalles: Detalles): OrdenReporte {
  return {
    columna: leerIdentificador(entrada.columna, `${ruta}.columna`, detalles),
    direccion: leerUnoDe(entrada.direccion, DIRECCIONES_ORDEN, `${ruta}.direccion`, detalles),
  };
}

/** Las claves van en un orden fijo; los filtros y las columnas ya salen así de su lectura. */
function huellaDe(datos: DatosDefinicionReporte): string {
  const canonica = {
    codigo: datos.codigo,
    productoCodigo: datos.productoCodigo,
    nombre: datos.nombre,
    descripcion: datos.descripcion,
    vista: datos.vista,
    alcance: datos.alcance,
    permiso: datos.permiso,
    datosPersonales: datos.datosPersonales,
    formatos: datos.formatos,
    filtros: datos.filtros.map(({ nombre, etiqueta, tipo, obligatorio, opciones }) => ({ nombre, etiqueta, tipo, obligatorio, opciones })),
    columnas: datos.columnas.map(({ nombre, etiqueta, tipo, total }) => ({ nombre, etiqueta, tipo, total })),
    orden: datos.orden.map(({ columna, direccion }) => ({ columna, direccion })),
  };
  return createHash('sha256').update(JSON.stringify(canonica)).digest('hex');
}
