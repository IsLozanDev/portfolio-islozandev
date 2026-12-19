import { APORTE_SIN_DATOS, type AportanteArco, type DatosAporte, type ResultadoAporte, type TitularAporte } from '@vitrina/plataforma/auditoria';
import { FINALIDADES, type ConsentimientoPort, type ConsentimientoVigente, type PersonaDetalle, type PersonaPort } from '@vitrina/plataforma/personas';

const CODIGO_APORTANTE_PER = 'PER';

/**
 * Spec 65: lo que TR-PER guarda del titular de una solicitud ARCO: identidad, roles, contactos, direcciones y
 * consentimientos vigentes. Vive aquí porque aud no importa per (PL-10). Sin persona enlazada no hay qué aportar.
 */
export class AportantePersonas implements AportanteArco {
  readonly codigo = CODIGO_APORTANTE_PER;

  constructor(
    private readonly personas: Pick<PersonaPort, 'obtener'>,
    private readonly consentimientos: Pick<ConsentimientoPort, 'vigente'>,
  ) {}

  async aportar({ personaTitularId }: TitularAporte): Promise<ResultadoAporte> {
    if (personaTitularId === null) return APORTE_SIN_DATOS;
    const persona = await this.personas.obtener(personaTitularId);
    return { estado: 'APORTADO', datos: { ...datosDePersona(persona), consentimientos: await this.consentimientosVigentes(persona.id) } };
  }

  /** Con el id que devolvió PER: si la persona fue absorbida, es el de la conservada. */
  private async consentimientosVigentes(personaId: string): Promise<DatosAporte[]> {
    const vigentes: DatosAporte[] = [];
    for (const finalidad of FINALIDADES) {
      const vigente = await this.consentimientos.vigente(personaId, finalidad);
      if (vigente) vigentes.push(datosDeConsentimiento(vigente));
    }
    return vigentes;
  }
}

function datosDePersona(persona: PersonaDetalle): DatosAporte {
  return {
    tipo_persona: persona.tipoPersona,
    tipo_documento: persona.tipoDocumento,
    numero_documento: persona.numeroDocumento,
    nombres: persona.nombres,
    apellido_paterno: persona.apellidoPaterno,
    apellido_materno: persona.apellidoMaterno,
    razon_social: persona.razonSocial,
    activo: persona.activo,
    roles: persona.roles.map(({ productoCodigo, rol, desde, hasta }) => ({ producto: productoCodigo, rol, desde, hasta })),
    contactos: persona.contactos.map(({ tipo, valor, principal }) => ({ tipo, valor, principal })),
    direcciones: persona.direcciones.map(({ direccion, referencia, ubigeo, distrito, provincia, departamento, principal }) => ({
      direccion,
      referencia,
      ubigeo,
      distrito,
      provincia,
      departamento,
      principal,
    })),
  };
}

function datosDeConsentimiento({ finalidad, versionTexto, canal, otorgadoEn }: ConsentimientoVigente): DatosAporte {
  return { finalidad, version_texto: versionTexto, canal, otorgado_en: otorgadoEn.toISOString() };
}
