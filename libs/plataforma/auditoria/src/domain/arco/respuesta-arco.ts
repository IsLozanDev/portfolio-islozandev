import type { DetalleCancelacion, EjecucionCancelacion } from './cancelacion-arco.js';
import { fechaDiaMesAnio, nombreDeDerecho } from './constancia-arco.js';
import type { DecisionArco } from './decision-arco.js';
import type { DecisionTomada, SolicitudArco } from './solicitud-arco.js';

/** Plantillas base de TR-NOT sembradas en db/02s_aud_arco_atencion.sql. */
const PLANTILLA_RESPUESTA_ARCO = 'ARCO_RESPUESTA';
const PLANTILLA_IMPROCEDENTE_ARCO = 'ARCO_IMPROCEDENTE';
const PLANTILLA_PRORROGA_ARCO = 'ARCO_PRORROGA';
/** Spec 68, sembrada en db/02x_aud_arco_cancelacion.sql. */
const PLANTILLA_CANCELACION_EJECUTADA = 'ARCO_CANCELACION_EJECUTADA';

/** Cómo lee el titular cada sistema, en el orden en que se le cuenta. Un ejecutor sin nombre aquí sale con su código. */
const NOMBRES_DE_SISTEMA: Readonly<Record<string, string>> = { PER: 'Personas', NOT: 'Notificaciones', FE: 'Facturación' };
const ORDEN_DE_SISTEMAS = Object.keys(NOMBRES_DE_SISTEMA);
const TEXTO_ANONIMIZADO = 'anonimizado';
const TEXTO_SIN_DATOS = 'no tenía datos tuyos';
const TEXTO_CONSERVADO = 'conservado por obligación legal';
const TEXTO_CONSERVADOS = 'conservados por obligación legal';

/** Cómo llega el compilado al titular; SIN_COMPILADO en los derechos que no son ACCESO. */
export type EntregaCompilado = 'ADJUNTO' | 'POR_EL_RESPONSABLE' | 'SIN_COMPILADO';

const DETALLES_DE_ENTREGA: Readonly<Record<EntregaCompilado, string>> = {
  ADJUNTO: 'Adjuntamos a este correo el compilado con los datos personales que tenemos registrados sobre ti.',
  POR_EL_RESPONSABLE:
    'El compilado con tus datos personales supera el tamaño que admite el correo: nuestro responsable de datos personales te lo entregará directamente.',
  SIN_COMPILADO: 'Lo aprobado ya se aplicó en nuestros sistemas.',
};

/** Cómo lee el titular la decisión: «Resultado: procede parcialmente». */
const RESULTADOS: Readonly<Record<DecisionArco, string>> = {
  PROCEDE: 'procede',
  PROCEDE_PARCIAL: 'procede parcialmente',
  IMPROCEDENTE: 'improcedente',
};

/** Lo que TR-NOT necesita para escribirle al titular. El fundamento es lo que el responsable le comunica. */
export interface MensajeTitularArco {
  plantilla: string;
  variables: Record<string, string>;
}

function variablesComunes(solicitud: SolicitudArco): Record<string, string> {
  return { numero: solicitud.datos.numero, derecho: nombreDeDerecho(solicitud.datos.derecho) };
}

export function mensajeDeImprocedencia(solicitud: SolicitudArco, fundamento: string): MensajeTitularArco {
  return { plantilla: PLANTILLA_IMPROCEDENTE_ARCO, variables: { ...variablesComunes(solicitud), fundamento } };
}

export function mensajeDeProrroga(solicitud: SolicitudArco, venceOriginalEn: string): MensajeTitularArco {
  return {
    plantilla: PLANTILLA_PRORROGA_ARCO,
    variables: {
      ...variablesComunes(solicitud),
      vence_original_en: fechaDiaMesAnio(venceOriginalEn),
      vence_en: fechaDiaMesAnio(solicitud.datos.plazo.venceEn),
    },
  };
}

/** «3 comprobantes conservados por obligación legal», con los conteos que dio el ejecutor. */
function textoConservado(detalle: DetalleCancelacion | null): string {
  const conteos = Object.entries(detalle ?? {});
  if (conteos.length === 0) return TEXTO_CONSERVADO;
  return conteos.map(([elemento, cantidad]) => `${cantidad} ${elemento} ${TEXTO_CONSERVADOS}`).join(', ');
}

function textoDeEjecucion({ resultado, detalle }: EjecucionCancelacion): string {
  if (resultado === 'BLOQUEADO_LEGAL') return textoConservado(detalle);
  if (resultado === 'ANONIMIZADO') return TEXTO_ANONIMIZADO;
  return TEXTO_SIN_DATOS;
}

/** Los ejecutores sin nombre conocido van al final. */
function posicionDeSistema(ejecutor: string): number {
  const posicion = ORDEN_DE_SISTEMAS.indexOf(ejecutor);
  return posicion === -1 ? ORDEN_DE_SISTEMAS.length : posicion;
}

/** «Personas: anonimizado. Facturación: 3 comprobantes conservados por obligación legal.» */
function sistemasDe(ejecuciones: readonly EjecucionCancelacion[]): string {
  return [...ejecuciones]
    .sort((una, otra) => posicionDeSistema(una.ejecutor) - posicionDeSistema(otra.ejecutor))
    .map((ejecucion) => `${NOMBRES_DE_SISTEMA[ejecucion.ejecutor] ?? ejecucion.ejecutor}: ${textoDeEjecucion(ejecucion)}.`)
    .join(' ');
}

/** Spec 68: la respuesta de una CANCELACION ejecutada cuenta qué hizo cada sistema, sin datos del titular. */
export function mensajeDeCancelacion(solicitud: SolicitudArco, decision: DecisionTomada, ejecuciones: readonly EjecucionCancelacion[]): MensajeTitularArco {
  return {
    plantilla: PLANTILLA_CANCELACION_EJECUTADA,
    variables: { numero: solicitud.datos.numero, resultado: RESULTADOS[decision.decision], fundamento: decision.fundamento, sistemas: sistemasDe(ejecuciones) },
  };
}

export function mensajeDeRespuesta(solicitud: SolicitudArco, decision: DecisionTomada, entrega: EntregaCompilado): MensajeTitularArco {
  return {
    plantilla: PLANTILLA_RESPUESTA_ARCO,
    variables: { ...variablesComunes(solicitud), resultado: RESULTADOS[decision.decision], fundamento: decision.fundamento, detalle: DETALLES_DE_ENTREGA[entrega] },
  };
}
