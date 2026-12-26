import { CANCELACION_SIN_DATOS, type EjecutorCancelacion, type ResultadoIntentoCancelacion, type TitularCancelacion } from '@vitrina/plataforma/auditoria';
import type { PersonaPort } from '@vitrina/plataforma/personas';

const CODIGO_EJECUTOR_PER = 'PER';

/**
 * Spec 68: la cancelación ARCO en TR-PER. Anonimiza la persona enlazada y sus alias. Sin persona, o si es jurídica,
 * no hay datos protegidos que borrar. Vive aquí porque aud no importa per (PL-10).
 */
export class EjecutorCancelacionPersonas implements EjecutorCancelacion {
  readonly codigo = CODIGO_EJECUTOR_PER;

  constructor(private readonly personas: Pick<PersonaPort, 'anonimizar'>) {}

  async ejecutar({ personaTitularId }: TitularCancelacion): Promise<ResultadoIntentoCancelacion> {
    if (personaTitularId === null) return CANCELACION_SIN_DATOS;
    const resultado = await this.personas.anonimizar(personaTitularId);
    if (!resultado.anonimizada) return CANCELACION_SIN_DATOS;
    return {
      resultado: 'ANONIMIZADO',
      detalle: {
        personas: resultado.personas,
        contactos: resultado.contactos,
        direcciones: resultado.direcciones,
        consentimientos_revocados: resultado.consentimientosRevocados,
      },
    };
  }
}
