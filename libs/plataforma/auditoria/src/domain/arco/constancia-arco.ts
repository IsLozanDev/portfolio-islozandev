import type { DerechoArco } from './derechos-arco.js';
import type { SolicitudArco } from './solicitud-arco.js';

/** Plantilla base de TR-NOT sembrada en db/02q_aud_arco.sql. */
export const PLANTILLA_CONSTANCIA_ARCO = 'ARCO_CONSTANCIA';

/** Cómo lo lee el titular: «para ejercer tu derecho de acceso». */
const NOMBRES_DERECHO: Readonly<Record<DerechoArco, string>> = {
  ACCESO: 'acceso',
  RECTIFICACION: 'rectificación',
  CANCELACION: 'cancelación',
  OPOSICION: 'oposición',
};

export function nombreDeDerecho(derecho: DerechoArco): string {
  return NOMBRES_DERECHO[derecho];
}

const FECHA_DE_CALENDARIO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` → `dd/mm/aaaa`. Una fecha de calendario no tiene zona: no se convierte. */
export function fechaDiaMesAnio(fecha: string): string {
  const partes = FECHA_DE_CALENDARIO.exec(fecha);
  if (!partes) return fecha;
  const [, anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
}

/** Variables de ARCO_CONSTANCIA: número, derecho y fechas. Nada del titular ni de la descripción (TR-RNF-026). */
export function variablesConstanciaArco(solicitud: SolicitudArco): Record<string, string> {
  const datos = solicitud.datos;
  return {
    numero: datos.numero,
    derecho: nombreDeDerecho(datos.derecho),
    recibida_en: fechaDiaMesAnio(datos.recibidaEn),
    vence_en: fechaDiaMesAnio(datos.plazo.venceEn),
  };
}
