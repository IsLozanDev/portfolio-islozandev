import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { AnonimizarPersona } from '../src/application/anonimizar-persona.js';
import { BuscarPersonaPorDocumento } from '../src/application/buscar-persona.js';
import { ConsultarConsentimientos } from '../src/application/consentimientos/consultar-consentimientos.js';
import { PublicarTextoFinalidad } from '../src/application/consentimientos/publicar-texto-finalidad.js';
import { RegistrarConsentimientos } from '../src/application/consentimientos/registrar-consentimientos.js';
import { FusionarPersonas } from '../src/application/duplicados/fusionar-personas.js';
import { ObtenerPersona } from '../src/application/obtener-persona.js';
import type { PersonaDetalle, RegistrarPersonaComando } from '../src/application/ports/persona.port.js';
import { RegistrarPersona } from '../src/application/registrar-persona.js';
import { registrarEsquemasPer } from '../src/infrastructure/event-schemas.js';
import { AHORA, crearDobles, type Dobles } from './support/dobles.js';

const JUANA_DNI: RegistrarPersonaComando = {
  tipoPersona: 'NATURAL',
  tipoDocumento: 'DNI',
  numeroDocumento: '45781236',
  nombres: 'Juana',
  apellidoPaterno: 'Quispe',
  apellidoMaterno: 'Mamani',
  celular: '987654321',
  correo: 'juana@correo.pe',
};
const JUANA_PASAPORTE: RegistrarPersonaComando = { ...JUANA_DNI, tipoDocumento: 'PASAPORTE', numeroDocumento: 'P1234567', apellidoMaterno: null, correo: 'juana@otro.pe' };
const EMPRESA: RegistrarPersonaComando = { tipoPersona: 'JURIDICA', tipoDocumento: 'RUC', numeroDocumento: '20100070970', razonSocial: 'Supermercados Peruanos S.A.', celular: '987654322' };
const TEXTO_PROMOCIONES = 'Acepto recibir promociones por WhatsApp y correo electrónico.';
const TEXTO_PRESTACION = 'Autorizo el tratamiento de mis datos para la prestación del servicio.';

describe('AnonimizarPersona (spec 68, TR-RF-090 y TR-RN-030)', () => {
  let dobles: Dobles;
  let anonimizar: AnonimizarPersona;
  let obtener: ObtenerPersona;

  const acepta = (finalidad: 'PROMOCIONES' | 'PRESTACION', versionTexto: string) => ({ finalidad, decision: 'ACEPTA' as const, versionTexto, accionExpresa: true });

  /** Juana con DNI que absorbió a Juana con pasaporte; cada una aceptó finalidades antes de fusionarse. */
  async function juanaConAlias(): Promise<{ conservada: PersonaDetalle; absorbida: PersonaDetalle }> {
    const registrar = new RegistrarPersona(dobles);
    const conservada = await registrar.ejecutar(JUANA_DNI);
    const absorbida = await registrar.ejecutar(JUANA_PASAPORTE);
    const publicar = new PublicarTextoFinalidad(dobles);
    await publicar.ejecutar({ finalidad: 'PROMOCIONES', version: '2026-03', texto: TEXTO_PROMOCIONES });
    await publicar.ejecutar({ finalidad: 'PRESTACION', version: 'v1', texto: TEXTO_PRESTACION });
    const consentir = new RegistrarConsentimientos(dobles);
    await consentir.ejecutar({ personaId: conservada.id, canal: 'WEB', decisiones: [acepta('PRESTACION', 'v1'), acepta('PROMOCIONES', '2026-03')] });
    await consentir.ejecutar({ personaId: absorbida.id, canal: 'PRESENCIAL', decisiones: [acepta('PROMOCIONES', '2026-03')] });
    await new FusionarPersonas(dobles).ejecutar({
      conservadaId: conservada.id,
      absorbidaId: absorbida.id,
      versionConservada: (await obtener.ejecutar(conservada.id)).version,
      versionAbsorbida: absorbida.version,
      camposElegidos: { datosBasicos: {}, principales: {} },
      motivo: 'Misma clienta registrada con pasaporte',
    });
    dobles.publicador.eventos.length = 0;
    dobles.auditoria.entradas.length = 0;
    return { conservada, absorbida };
  }

  beforeEach(() => {
    dobles = crearDobles();
    anonimizar = new AnonimizarPersona(dobles);
    obtener = new ObtenerPersona(dobles);
  });

  it('TR-CA-221 adaptado: anonimiza la persona y su alias, revoca con ARCO y audita solo conteos', async () => {
    const { conservada, absorbida } = await juanaConAlias();

    const resultado = await anonimizar.ejecutar(conservada.id);

    expect(resultado).toEqual({ anonimizada: true, personas: 2, contactos: 4, direcciones: 0, consentimientosRevocados: 3 });
    for (const id of [conservada.id, absorbida.id]) {
      const ficha = await dobles.personas.obtener(id);
      expect(ficha).toMatchObject({ nombres: 'ANONIMIZADO', apellidoPaterno: 'ANONIMIZADO', apellidoMaterno: null, activo: false, anonimizadaEn: AHORA });
      expect(ficha?.documento.numero).toMatch(/^X[0-9a-f]{11}$/);
      expect(ficha?.contactos.every((contacto) => contacto.valor.startsWith('anonimizado-'))).toBe(true);
    }
    const vigentes = await new ConsultarConsentimientos(dobles).vigentes(conservada.id);
    expect(vigentes.every(({ decision }) => decision === null || decision.decision !== 'ACEPTA' || decision.canalRevocacion === 'ARCO')).toBe(true);
    expect(dobles.auditoria.entradas).toEqual([
      {
        accion: 'plat.persona.anonimizar',
        entidadTipo: 'persona',
        entidadId: conservada.id,
        despues: { alias: [absorbida.id], personas: 2, contactos: 4, direcciones: 0, consentimientos_revocados: 3 },
      },
    ]);
    expect(JSON.stringify(dobles.auditoria.entradas)).not.toMatch(/Juana|Quispe|45781236|P1234567|juana@/);
  });

  it('cada revocación publica consentimiento.revocado@2 con el canal ARCO, que cumple su esquema', async () => {
    const { conservada } = await juanaConAlias();

    await anonimizar.ejecutar(conservada.id);

    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasPer(validador);
    expect(dobles.publicador.tipos()).toEqual(['consentimiento.revocado', 'consentimiento.revocado', 'consentimiento.revocado']);
    for (const evento of dobles.publicador.eventos) {
      expect(evento).toMatchObject({ schemaVersion: 2, payload: { canal: 'ARCO' } });
      expect(() => validador.validate(evento)).not.toThrow();
    }
  });

  it('pedida por el id del alias anonimiza desde la conservada', async () => {
    const { conservada, absorbida } = await juanaConAlias();

    expect(await anonimizar.ejecutar(absorbida.id)).toMatchObject({ anonimizada: true, personas: 2 });
    expect(dobles.auditoria.entradas.map((entrada) => entrada.entidadId)).toEqual([conservada.id]);
  });

  it('una anonimizada no sale por su documento original', async () => {
    const { conservada } = await juanaConAlias();
    await anonimizar.ejecutar(conservada.id);

    const encontrada = await new BuscarPersonaPorDocumento(dobles).ejecutar({ tipo: 'DNI', numero: JUANA_DNI.numeroDocumento, puedePrellenar: false });

    expect(encontrada).toEqual({ encontrada: false, prellenado: null });
  });

  it('repetirla no vuelve a tocar nada ni audita de nuevo', async () => {
    const { conservada } = await juanaConAlias();
    await anonimizar.ejecutar(conservada.id);
    dobles.publicador.eventos.length = 0;

    expect(await anonimizar.ejecutar(conservada.id)).toEqual({ anonimizada: true, personas: 0, contactos: 0, direcciones: 0, consentimientosRevocados: 0 });
    expect(dobles.auditoria.entradas).toHaveLength(1);
    expect(dobles.publicador.eventos).toEqual([]);
  });

  it('una persona jurídica no se anonimiza ni se audita', async () => {
    const empresa = await new RegistrarPersona(dobles).ejecutar(EMPRESA);
    dobles.auditoria.entradas.length = 0;

    expect(await anonimizar.ejecutar(empresa.id)).toEqual({ anonimizada: false, personas: 0, contactos: 0, direcciones: 0, consentimientosRevocados: 0 });
    expect(await obtener.ejecutar(empresa.id)).toMatchObject({ razonSocial: EMPRESA.razonSocial, numeroDocumento: EMPRESA.numeroDocumento, activo: true });
    expect(dobles.auditoria.entradas).toEqual([]);
  });
});
