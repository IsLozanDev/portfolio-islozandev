import { ESTADOS_VERIFICABLES, ETIQUETAS_ESTADO_DOMINIO, type EstadoDominioVigente } from '../models/estado-dominio';
import { MENSAJES_MARCA } from '../models/mensajes-sitio';
import { dominioPropioDe, subdominioDe, type MarcaSitio, type Sitio } from '../models/sitio';

const SEPARADOR = ' · ';

export type SeccionSitio = 'direcciones' | 'marca';

function enMinusculaInicial(texto: string): string {
  return texto.charAt(0).toLowerCase() + texto.slice(1);
}

/** «donlucho.sazonpos.pe · www.polleriadonlucho.pe pendiente de DNS». */
export function resumenDirecciones(sitio: Sitio): string {
  const subdominio = subdominioDe(sitio)?.host ?? sitio.subdominio;
  const propio = dominioPropioDe(sitio);
  if (!propio) return subdominio;
  const estado = ETIQUETAS_ESTADO_DOMINIO[propio.estado as EstadoDominioVigente];
  const descripcionPropio = estado ? `${propio.host} ${enMinusculaInicial(estado)}` : propio.host;
  return [subdominio, descripcionPropio].join(SEPARADOR);
}

/** «Roboto · primario #0f766e · con logo». */
export function resumenMarca(marca: MarcaSitio): string {
  const logo = marca.logoArchivoId ? MENSAJES_MARCA.conLogo : MENSAJES_MARCA.sinLogo;
  return [marca.tipografia, `${MENSAJES_MARCA.primario} ${marca.colorPrimario}`, logo].join(SEPARADOR);
}

/** Se expande «Direcciones» si el dominio propio espera DNS o falló; si no, «Marca». */
export function seccionInicial(sitio: Sitio): SeccionSitio {
  const propio = dominioPropioDe(sitio);
  return propio && ESTADOS_VERIFICABLES.includes(propio.estado) ? 'direcciones' : 'marca';
}
