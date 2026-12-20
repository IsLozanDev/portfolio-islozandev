import type {
  ContactoSitio,
  EnlaceLegal,
  EnlaceLegalSitio,
  EnlaceSitio,
  FilaHorario,
  MarcoResuelto,
  RedSitio,
} from '@vitrina/plataforma/cms-render';
import type { EstadoPagina } from './estado-pagina';

/** Los mismos límites que valida la API (`domain/marco.ts` de cms, spec 84d). */
export const LIMITES_MARCO = {
  nombre: 60,
  frase: 120,
  direccion: 200,
  telefono: 20,
  correo: 120,
  filasHorario: 7,
  textoHorario: 40,
  urlRed: 200,
  navegacion: 6,
  etiqueta: 30,
  urlLegal: 300,
  razonSocial: 160,
} as const;

export interface EnlaceNavegacionMarco extends EnlaceSitio {
  pagina_id: string;
}

export interface EnlaceLegalMarco extends EnlaceLegalSitio {
  pagina_id: string | null;
  url: string | null;
}

/** El marco de la vista del sitio: lo que pinta `cms-render` más los ids que necesita el formulario. Sin mapeo, en snake_case. */
export interface MarcoSitio extends Omit<MarcoResuelto, 'navegacion' | 'legales'> {
  navegacion: EnlaceNavegacionMarco[];
  legales: Partial<Record<EnlaceLegal, EnlaceLegalMarco>>;
}

export const MARCO_SIN_CONFIGURAR: MarcoSitio = { navegacion: [], legales: {} };

const ESTADO_PUBLICADA: EstadoPagina = 'PUBLICADA';

export interface AnclaEnlazable {
  ancla: string;
  tipo: string;
  titulo: string | null;
}

/** `GET /sitios/{id}/paginas-enlazables`: las páginas del sitio con las anclas de su contenido actual. */
export interface PaginaEnlazable {
  id: string;
  titulo: string;
  slug: string;
  estado: EstadoPagina;
  anclas: AnclaEnlazable[];
}

export function estaPublicada(pagina: PaginaEnlazable): boolean {
  return pagina.estado === ESTADO_PUBLICADA;
}

export type CargaEnlaceLegal = { pagina_id: string } | { url: string };

export interface CargaEnlaceNavegacion {
  pagina_id: string;
  ancla?: string;
  etiqueta?: string;
}

/** Cuerpo del `PUT /v1/cms/sitios/{id}/marco`: el marco completo, sin campos vacíos, y la versión que se leyó. */
export interface CargaCambiarMarco {
  nombre: string;
  frase?: string;
  contacto?: ContactoSitio;
  horario?: FilaHorario[];
  redes?: Partial<Record<RedSitio, string>>;
  navegacion?: CargaEnlaceNavegacion[];
  legales?: Partial<Record<EnlaceLegal, CargaEnlaceLegal>>;
  razon_social?: string;
  version: number;
}

const SEPARADOR = ' · ';
const UNA_RED = 1;

function enumerar(partes: readonly string[]): string {
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

function textoRedes(cantidad: number): string {
  return cantidad === UNA_RED ? '1 red' : `${cantidad} redes`;
}

/** «Pollería Don Lucho · contacto, horario y 2 redes · libro de reclamaciones enlazado», o «Sin configurar». */
export function resumenDeMarco(marco: MarcoSitio): string {
  if (!marco.nombre) return 'Sin configurar';
  const cantidadRedes = Object.keys(marco.redes ?? {}).length;
  const datos = [
    ...(marco.contacto && Object.keys(marco.contacto).length ? ['contacto'] : []),
    ...(marco.horario?.length ? ['horario'] : []),
    ...(cantidadRedes ? [textoRedes(cantidadRedes)] : []),
  ];
  const libro = marco.legales.libro_reclamaciones ? 'libro de reclamaciones enlazado' : 'sin libro de reclamaciones';
  return [marco.nombre, enumerar(datos), libro].filter(Boolean).join(SEPARADOR);
}

/** Configurado y sin enlace al libro: la cabecera de la sección lo advierte, sin bloquear el guardado. */
export function faltaLibroReclamaciones(marco: MarcoSitio): boolean {
  return !!marco.nombre && !marco.legales.libro_reclamaciones;
}
