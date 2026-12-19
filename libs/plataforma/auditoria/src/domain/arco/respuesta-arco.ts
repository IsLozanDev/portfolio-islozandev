import { fechaDiaMesAnio, nombreDeDerecho } from './constancia-arco.js';
import type { DecisionArco } from './decision-arco.js';
import type { DecisionTomada, SolicitudArco } from './solicitud-arco.js';

/** Plantillas base de TR-NOT sembradas en db/02s_aud_arco_atencion.sql. */
const PLANTILLA_RESPUESTA_ARCO = 'ARCO_RESPUESTA';
const PLANTILLA_IMPROCEDENTE_ARCO = 'ARCO_IMPROCEDENTE';
const PLANTILLA_PRORROGA_ARCO = 'ARCO_PRORROGA';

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

export function mensajeDeRespuesta(solicitud: SolicitudArco, decision: DecisionTomada, entrega: EntregaCompilado): MensajeTitularArco {
  return {
    plantilla: PLANTILLA_RESPUESTA_ARCO,
    variables: { ...variablesComunes(solicitud), resultado: RESULTADOS[decision.decision], fundamento: decision.fundamento, detalle: DETALLES_DE_ENTREGA[entrega] },
  };
}
