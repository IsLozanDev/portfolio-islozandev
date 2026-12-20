import { esAnclaValida } from './bloques/ancla.js';
import { MarcoInvalidoError } from './errores.js';

export const NOMBRE_SITIO_MAXIMO = 60;
export const FRASE_MAXIMA = 120;
export const DIRECCION_MAXIMA = 200;
export const TELEFONO_MAXIMO = 20;
export const CORREO_MAXIMO = 120;
export const FILAS_HORARIO_MAXIMAS = 7;
export const TEXTO_HORARIO_MAXIMO = 40;
export const URL_RED_MAXIMA = 200;
export const NAVEGACION_MAXIMA = 6;
export const ETIQUETA_ENLACE_MAXIMA = 30;
export const URL_LEGAL_MAXIMA = 300;
export const RAZON_SOCIAL_MAXIMA = 160;

/** Dígitos, espacios, `+`, paréntesis y guion: «01 555 0134», «+51 (1) 555-0134». */
const FORMATO_TELEFONO = /^[0-9 +()-]+$/;
/** Celular peruano: 9 dígitos que empiezan en 9. Se guarda sin espacios. */
const FORMATO_WHATSAPP = /^9\d{8}$/;
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROTOCOLO_SEGURO = 'https:';

export const REDES_SITIO = ['facebook', 'instagram', 'tiktok'] as const;
export type RedSitio = (typeof REDES_SITIO)[number];
const DOMINIO_DE_RED: Record<RedSitio, string> = { facebook: 'facebook.com', instagram: 'instagram.com', tiktok: 'tiktok.com' };

export const ENLACES_LEGALES = ['libro_reclamaciones', 'privacidad', 'terminos'] as const;
export type TipoEnlaceLegal = (typeof ENLACES_LEGALES)[number];

const CAMPOS_MARCO = ['nombre', 'frase', 'contacto', 'horario', 'redes', 'navegacion', 'legales', 'razon_social'];
const CAMPOS_CONTACTO = ['direccion', 'telefono', 'whatsapp', 'correo'];
const CAMPOS_HORARIO = ['dias', 'horas'];
const CAMPOS_ENLACE_NAVEGACION = ['pagina_id', 'ancla', 'etiqueta'];

export interface ContactoSitio {
  direccion?: string;
  telefono?: string;
  whatsapp?: string;
  correo?: string;
}

export interface FilaHorario {
  dias: string;
  horas: string;
}

export interface EnlaceNavegacion {
  pagina_id: string;
  ancla?: string;
  etiqueta?: string;
}

/** A una página del sitio o a una dirección externa, nunca las dos. */
export type EnlaceLegal = { pagina_id: string } | { url: string };

/**
 * El marco del sitio (84d): cabecera y pie, iguales en todas las páginas. Se guarda tal cual en `cms.sitio.marco` y
 * viaja igual por la API; por eso usa los nombres de la API. Los campos opcionales vacíos no se guardan.
 */
export interface DatosMarco {
  nombre?: string;
  frase?: string;
  contacto?: ContactoSitio;
  horario?: FilaHorario[];
  redes?: Partial<Record<RedSitio, string>>;
  navegacion?: EnlaceNavegacion[];
  legales?: Partial<Record<TipoEnlaceLegal, EnlaceLegal>>;
  razon_social?: string;
}

/** Una página enlazada desde el marco y, si lo lleva, el ancla de la sección. */
export interface DestinoEnlazado {
  campo: string;
  paginaId: string;
  ancla?: string;
}

/** Cabecera y pie del sitio. Solo `nombre` es obligatorio para guardar; un sitio sin configurar tiene `MARCO_VACIO`. */
export class MarcoSitio {
  private constructor(readonly datos: Readonly<DatosMarco>) {}

  /** Valida el marco completo que llega de la API: no se guarda a medias. Sin HTML que limpiar: todo se muestra como texto. */
  static crear(entrada: unknown): MarcoSitio {
    const marco = exigirObjeto(entrada, 'marco', CAMPOS_MARCO);
    const datos: DatosMarco = {
      nombre: exigirTexto(marco['nombre'], 'nombre', NOMBRE_SITIO_MAXIMO),
      frase: textoOpcional(marco['frase'], 'frase', FRASE_MAXIMA),
      contacto: contactoOpcional(marco['contacto']),
      horario: horarioOpcional(marco['horario']),
      redes: redesOpcionales(marco['redes']),
      navegacion: navegacionOpcional(marco['navegacion']),
      legales: legalesOpcionales(marco['legales']),
      razon_social: textoOpcional(marco['razon_social'], 'razon_social', RAZON_SOCIAL_MAXIMA),
    };
    return new MarcoSitio(sinVacios(datos));
  }

  /** Lo guardado ya pasó por `crear`. */
  static reconstituir(datos: DatosMarco): MarcoSitio {
    return new MarcoSitio(datos);
  }

  get estaVacio(): boolean {
    return Object.keys(this.datos).length === 0;
  }

  /** Cada página que enlaza el marco, para comprobar que es del sitio y que el ancla existe. */
  destinosEnlazados(): DestinoEnlazado[] {
    const deNavegacion = (this.datos.navegacion ?? []).map((enlace, indice) => ({
      campo: `navegacion/${indice}`,
      paginaId: enlace.pagina_id,
      ...(enlace.ancla === undefined ? {} : { ancla: enlace.ancla }),
    }));
    const deLegales = ENLACES_LEGALES.flatMap((tipo) => {
      const enlace = this.datos.legales?.[tipo];
      return enlace && 'pagina_id' in enlace ? [{ campo: `legales/${tipo}`, paginaId: enlace.pagina_id }] : [];
    });
    return [...deNavegacion, ...deLegales];
  }
}

export const MARCO_VACIO = MarcoSitio.reconstituir({});

function contactoOpcional(entrada: unknown): ContactoSitio | undefined {
  if (entrada === undefined) return undefined;
  const contacto = exigirObjeto(entrada, 'contacto', CAMPOS_CONTACTO);
  return vacioComoAusente({
    direccion: textoOpcional(contacto['direccion'], 'contacto/direccion', DIRECCION_MAXIMA),
    telefono: telefonoOpcional(contacto['telefono']),
    whatsapp: whatsappOpcional(contacto['whatsapp']),
    correo: correoOpcional(contacto['correo']),
  });
}

function telefonoOpcional(entrada: unknown): string | undefined {
  const telefono = textoOpcional(entrada, 'contacto/telefono', TELEFONO_MAXIMO);
  if (telefono !== undefined && !FORMATO_TELEFONO.test(telefono)) {
    throw new MarcoInvalidoError('contacto/telefono', 'solo dígitos, espacios, +, paréntesis y guion');
  }
  return telefono;
}

function whatsappOpcional(entrada: unknown): string | undefined {
  const whatsapp = textoOpcional(entrada, 'contacto/whatsapp', TELEFONO_MAXIMO)?.replaceAll(' ', '');
  if (whatsapp !== undefined && !FORMATO_WHATSAPP.test(whatsapp)) {
    throw new MarcoInvalidoError('contacto/whatsapp', 'celular peruano de 9 dígitos que empieza en 9');
  }
  return whatsapp;
}

function correoOpcional(entrada: unknown): string | undefined {
  const correo = textoOpcional(entrada, 'contacto/correo', CORREO_MAXIMO);
  if (correo !== undefined && !FORMATO_CORREO.test(correo)) throw new MarcoInvalidoError('contacto/correo', 'no es un correo válido');
  return correo;
}

function horarioOpcional(entrada: unknown): FilaHorario[] | undefined {
  const filas = listaOpcional(entrada, 'horario', FILAS_HORARIO_MAXIMAS);
  return filas?.map((fila, indice) => {
    const campo = `horario/${indice}`;
    const horario = exigirObjeto(fila, campo, CAMPOS_HORARIO);
    return {
      dias: exigirTexto(horario['dias'], `${campo}/dias`, TEXTO_HORARIO_MAXIMO),
      horas: exigirTexto(horario['horas'], `${campo}/horas`, TEXTO_HORARIO_MAXIMO),
    };
  });
}

function redesOpcionales(entrada: unknown): Partial<Record<RedSitio, string>> | undefined {
  if (entrada === undefined) return undefined;
  const redes = exigirObjeto(entrada, 'redes', REDES_SITIO);
  const urls = Object.fromEntries(REDES_SITIO.map((red) => [red, urlDeRed(redes[red], red)]));
  return vacioComoAusente(urls as Partial<Record<RedSitio, string>>);
}

function urlDeRed(entrada: unknown, red: RedSitio): string | undefined {
  const campo = `redes/${red}`;
  const url = urlSeguraOpcional(entrada, campo, URL_RED_MAXIMA);
  if (url === undefined) return undefined;
  const host = new URL(url).hostname;
  const dominio = DOMINIO_DE_RED[red];
  if (host !== dominio && !host.endsWith(`.${dominio}`)) throw new MarcoInvalidoError(campo, `debe ser una dirección de ${dominio}`);
  return url;
}

function navegacionOpcional(entrada: unknown): EnlaceNavegacion[] | undefined {
  const enlaces = listaOpcional(entrada, 'navegacion', NAVEGACION_MAXIMA)?.map(enlaceNavegacion);
  if (enlaces === undefined) return undefined;
  exigirDestinosUnicos(enlaces);
  return enlaces;
}

function enlaceNavegacion(entrada: unknown, indice: number): EnlaceNavegacion {
  const campo = `navegacion/${indice}`;
  const enlace = exigirObjeto(entrada, campo, CAMPOS_ENLACE_NAVEGACION);
  const paginaId = exigirPaginaId(enlace['pagina_id'], `${campo}/pagina_id`);
  const ancla = anclaOpcional(enlace['ancla'], `${campo}/ancla`);
  const etiqueta = textoOpcional(enlace['etiqueta'], `${campo}/etiqueta`, ETIQUETA_ENLACE_MAXIMA);
  if (ancla !== undefined && etiqueta === undefined) {
    throw new MarcoInvalidoError(`${campo}/etiqueta`, 'es obligatoria en un enlace a una sección');
  }
  return sinVacios({ pagina_id: paginaId, ancla, etiqueta }) as EnlaceNavegacion;
}

function anclaOpcional(entrada: unknown, campo: string): string | undefined {
  if (entrada === undefined) return undefined;
  if (typeof entrada !== 'string' || !esAnclaValida(entrada)) throw new MarcoInvalidoError(campo, 'no es un ancla válida');
  return entrada;
}

function exigirDestinosUnicos(enlaces: readonly EnlaceNavegacion[]): void {
  const vistos = new Set<string>();
  for (const [indice, enlace] of enlaces.entries()) {
    const destino = `${enlace.pagina_id}#${enlace.ancla ?? ''}`;
    if (vistos.has(destino)) throw new MarcoInvalidoError(`navegacion/${indice}`, 'repite la página y la sección de otro enlace');
    vistos.add(destino);
  }
}

function legalesOpcionales(entrada: unknown): Partial<Record<TipoEnlaceLegal, EnlaceLegal>> | undefined {
  if (entrada === undefined) return undefined;
  const legales = exigirObjeto(entrada, 'legales', ENLACES_LEGALES);
  const enlaces = Object.fromEntries(ENLACES_LEGALES.map((tipo) => [tipo, enlaceLegal(legales[tipo], `legales/${tipo}`)]));
  return vacioComoAusente(enlaces as Partial<Record<TipoEnlaceLegal, EnlaceLegal>>);
}

function enlaceLegal(entrada: unknown, campo: string): EnlaceLegal | undefined {
  if (entrada === undefined) return undefined;
  const enlace = exigirObjeto(entrada, campo, ['pagina_id', 'url']);
  const conPagina = enlace['pagina_id'] !== undefined;
  const conUrl = enlace['url'] !== undefined;
  if (conPagina === conUrl) throw new MarcoInvalidoError(campo, 'lleva pagina_id o url, uno de los dos');
  if (conPagina) return { pagina_id: exigirPaginaId(enlace['pagina_id'], `${campo}/pagina_id`) };
  return { url: exigirUrlSegura(enlace['url'], `${campo}/url`, URL_LEGAL_MAXIMA) };
}

function exigirPaginaId(entrada: unknown, campo: string): string {
  if (typeof entrada !== 'string' || !FORMATO_UUID.test(entrada)) throw new MarcoInvalidoError(campo, 'debe ser un uuid');
  return entrada.toLowerCase();
}

function urlSeguraOpcional(entrada: unknown, campo: string, maximo: number): string | undefined {
  const texto = textoOpcional(entrada, campo, maximo);
  return texto === undefined ? undefined : exigirUrlSegura(texto, campo, maximo);
}

function exigirUrlSegura(entrada: unknown, campo: string, maximo: number): string {
  const texto = exigirTexto(entrada, campo, maximo);
  if (!URL.canParse(texto) || new URL(texto).protocol !== PROTOCOLO_SEGURO) {
    throw new MarcoInvalidoError(campo, 'debe ser una dirección que empiece con https://');
  }
  return texto;
}

function exigirTexto(entrada: unknown, campo: string, maximo: number): string {
  const texto = textoOpcional(entrada, campo, maximo);
  if (texto === undefined) throw new MarcoInvalidoError(campo, 'es obligatorio');
  return texto;
}

/** Recorta espacios; vacío cuenta como ausente. */
function textoOpcional(entrada: unknown, campo: string, maximo: number): string | undefined {
  if (entrada === undefined || entrada === null) return undefined;
  if (typeof entrada !== 'string') throw new MarcoInvalidoError(campo, 'debe ser texto');
  const texto = entrada.trim();
  if (texto.length > maximo) throw new MarcoInvalidoError(campo, `lleva como máximo ${maximo} caracteres`);
  return texto.length === 0 ? undefined : texto;
}

function listaOpcional(entrada: unknown, campo: string, maximo: number): unknown[] | undefined {
  if (entrada === undefined) return undefined;
  if (!Array.isArray(entrada)) throw new MarcoInvalidoError(campo, 'debe ser una lista');
  if (entrada.length > maximo) throw new MarcoInvalidoError(campo, `admite como máximo ${maximo}`);
  return entrada.length === 0 ? undefined : entrada;
}

function exigirObjeto(entrada: unknown, campo: string, camposPermitidos: readonly string[]): Record<string, unknown> {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) throw new MarcoInvalidoError(campo, 'debe ser un objeto');
  const desconocido = Object.keys(entrada).find((clave) => !camposPermitidos.includes(clave));
  if (desconocido !== undefined) throw new MarcoInvalidoError(`${campo}/${desconocido}`, 'campo desconocido');
  return entrada as Record<string, unknown>;
}

/** Quita las claves sin valor: lo vacío no se guarda. */
function sinVacios<T extends object>(objeto: T): T {
  return Object.fromEntries(Object.entries(objeto).filter(([, valor]) => valor !== undefined)) as T;
}

/** Como `sinVacios`, y un grupo que queda sin claves cuenta como ausente. */
function vacioComoAusente<T extends object>(objeto: T): T | undefined {
  const limpio = sinVacios(objeto);
  return Object.keys(limpio).length === 0 ? undefined : limpio;
}
