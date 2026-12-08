import type { TitularPersona } from '@vitrina/plataforma/auditoria';
import type { PersonaPort } from '@vitrina/plataforma/personas';

/**
 * Spec 64: enlace opcional del titular ARCO con la persona de PER del tenant, sin consultar TR-IDN. Un documento con
 * formato inválido para PER responde 422 (DOCUMENTO_INVALIDO), como al registrar una persona.
 */
export class TitularPersonaPersonas implements TitularPersona {
  constructor(private readonly personas: Pick<PersonaPort, 'buscarPorDocumento'>) {}

  async personaId(tipoDocumento: string, numeroDocumento: string): Promise<string | null> {
    const persona = await this.personas.buscarPorDocumento(tipoDocumento, numeroDocumento);
    return persona?.id ?? null;
  }
}
