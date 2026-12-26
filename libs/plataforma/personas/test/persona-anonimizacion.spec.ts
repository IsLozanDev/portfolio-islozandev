import { readFile } from 'node:fs/promises';
import { CANALES_REVOCACION, Consentimiento } from '../src/domain/consentimiento.js';
import { ConsentimientosDePersona } from '../src/domain/consentimientos-de-persona.js';
import { Contacto, type TipoContacto } from '../src/domain/contacto.js';
import { Direccion } from '../src/domain/direccion.js';
import { DocumentoIdentidad } from '../src/domain/documento-identidad.js';
import { AnonimizacionNoAplicaError, PersonaAnonimizadaError } from '../src/domain/errores.js';
import { Persona, type DatosRegistroPersona } from '../src/domain/persona.js';

const PERSONA_ID = '68000000-0000-4000-8000-0000000000a1';
const TENANT_ID = '68000000-0000-4000-8000-00000000000a';
const OPERADOR = '68000000-0000-4000-8000-0000000000e1';
const ANTES = new Date('2026-03-10T15:00:00Z');
const AHORA = new Date('2026-12-26T15:00:00Z');
const CAYMA = { distrito: 'CAYMA', provincia: 'AREQUIPA', departamento: 'AREQUIPA' };
const MIGRACION_ANONIMIZACION = new URL('../../../../db/02w_per_anonimizacion.sql', import.meta.url);

let siguienteId = 0;
const idNuevo = () => `68000000-0000-4000-8000-${String((siguienteId += 1)).padStart(12, '0')}`;
const contacto = (tipo: TipoContacto, valor: string, principal = false) => Contacto.crear({ id: idNuevo(), tipo, valor, principal });
const direccion = (texto: string, principal = false) =>
  Direccion.crear({ id: idNuevo(), direccion: texto, referencia: 'Frente al parque', ubigeo: '040103', ubicacion: CAYMA, principal });

function juana(cambios: Partial<DatosRegistroPersona> = {}): Persona {
  const persona = Persona.registrar({
    id: PERSONA_ID,
    tenantId: TENANT_ID,
    tipoPersona: 'NATURAL',
    documento: DocumentoIdentidad.crear('DNI', '45781236'),
    nombres: 'Juana',
    apellidoPaterno: 'Quispe',
    apellidoMaterno: 'Mamani',
    contactos: [contacto('CELULAR', '987654321', true), contacto('CORREO', 'juana@vitrina.pe', true), contacto('CORREO', 'juana@otro.pe')],
    ...cambios,
  });
  persona.agregarDireccion(direccion('Av. Ejército 710', true));
  persona.pullEvents();
  return persona;
}

describe('Persona.anonimizar (spec 68, TR-RF-090)', () => {
  it('reemplaza nombres, documento, contactos y direcciones, conserva ids y principales, y la deja inactiva sin evento', () => {
    const persona = juana();
    const version = persona.version;
    const contactosAntes = persona.contactos.map(({ id, tipo, principal }) => ({ id, tipo, principal }));

    const conteo = persona.anonimizar(AHORA);

    expect(conteo).toEqual({ contactos: 3, direcciones: 1 });
    expect(persona).toMatchObject({ nombres: 'ANONIMIZADO', apellidoPaterno: 'ANONIMIZADO', apellidoMaterno: null, razonSocial: null, activo: false });
    expect(persona.anonimizadaEn).toEqual(AHORA);
    expect(persona.documento).toMatchObject({ tipo: 'DNI', numero: 'X000000000a1' });
    expect(persona.contactos.map(({ id, tipo, valor, principal }) => ({ id, tipo, principal, valor }))).toEqual(
      contactosAntes.map((previo, indice) => ({ ...previo, valor: ['anonimizado-1', 'anonimizado-1', 'anonimizado-2'][indice] })),
    );
    expect(persona.direcciones).toMatchObject([{ direccion: 'anonimizado', referencia: null, ubigeo: '040103', principal: true }]);
    expect(persona.version).toBe(version + 1);
    expect(persona.pullEvents()).toEqual([]);
  });

  it('el documento de reemplazo cabe en 12 caracteres y se deriva del id: otra persona tiene otro', () => {
    const otra = DocumentoIdentidad.anonimizado('CE', '68000000-0000-4000-8000-0000000000b7');

    expect(DocumentoIdentidad.anonimizado('DNI', PERSONA_ID).numero).toHaveLength(12);
    expect(otra).toMatchObject({ tipo: 'CE', numero: 'X000000000b7' });
  });

  it('una anonimizada no se vuelve a anonimizar ni admite cambios', () => {
    const persona = juana();
    persona.anonimizar(AHORA);

    const cambios = [
      () => persona.anonimizar(AHORA),
      () => persona.cambiarDatosBasicos({ nombres: 'Juana' }),
      () => persona.agregarContacto(contacto('CORREO', 'juana@nuevo.pe')),
      () => persona.agregarDireccion(direccion('Calle Mercaderes 120')),
      () => persona.asignarRol('REST', 'CLIENTE', '2026-12-26'),
    ];
    for (const cambio of cambios) expect(cambio).toThrow(PersonaAnonimizadaError);
  });

  it('no se fusiona con una anonimizada', () => {
    const anonimizada = juana();
    anonimizada.anonimizar(AHORA);
    const otra = Persona.registrar({
      id: idNuevo(),
      tenantId: TENANT_ID,
      tipoPersona: 'NATURAL',
      documento: DocumentoIdentidad.crear('PASAPORTE', 'P1234567'),
      nombres: 'Juana',
      apellidoPaterno: 'Quispe',
      contactos: [contacto('CELULAR', '987654321', true)],
    });

    expect(() => otra.absorber(anonimizada, { datosBasicos: {}, principales: {} }, idNuevo())).toThrow(PersonaAnonimizadaError);
    expect(() => anonimizada.absorber(otra, { datosBasicos: {}, principales: {} }, idNuevo())).toThrow(PersonaAnonimizadaError);
  });

  it('una persona jurídica no se anonimiza: la Ley 29733 protege a las naturales', () => {
    const empresa = Persona.registrar({
      id: idNuevo(),
      tenantId: TENANT_ID,
      tipoPersona: 'JURIDICA',
      documento: DocumentoIdentidad.crear('RUC', '20100070970'),
      razonSocial: 'Supermercados Peruanos S.A.',
      contactos: [contacto('CELULAR', '987654321', true)],
    });

    expect(() => empresa.anonimizar(AHORA)).toThrow(AnonimizacionNoAplicaError);
    expect(empresa.anonimizadaEn).toBeNull();
  });
});

describe('ConsentimientosDePersona.revocarVigentes (TR-RN-030)', () => {
  const decision = (finalidad: 'PRESTACION' | 'PROMOCIONES' | 'DATOS_SALUD', tipo: 'ACEPTA' | 'RECHAZA') =>
    Consentimiento.reconstituir({
      id: `previo-${finalidad}`,
      personaId: PERSONA_ID,
      finalidad,
      decision: tipo,
      versionTexto: 'v1',
      canal: 'WEB',
      evidenciaArchivoId: null,
      registradoPor: OPERADOR,
      registradoEn: ANTES,
      revocacion: null,
    });

  it('revoca con el canal ARCO cada ACEPTA vigente y deja los rechazos', () => {
    const historial = new ConsentimientosDePersona(PERSONA_ID, [decision('PRESTACION', 'ACEPTA'), decision('PROMOCIONES', 'ACEPTA'), decision('DATOS_SALUD', 'RECHAZA')]);

    const revocados = historial.revocarVigentes(OPERADOR, 'ARCO', AHORA);

    expect(revocados.map(({ finalidad, revocacion }) => [finalidad, revocacion])).toEqual([
      ['PRESTACION', { revocadoEn: AHORA, revocadoPor: OPERADOR, canal: 'ARCO' }],
      ['PROMOCIONES', { revocadoEn: AHORA, revocadoPor: OPERADOR, canal: 'ARCO' }],
    ]);
    expect(new ConsentimientosDePersona(PERSONA_ID, []).revocarVigentes(OPERADOR, 'ARCO', AHORA)).toEqual([]);
  });

  it('los canales de revocación son los del CHECK de 02w_per_anonimizacion.sql', async () => {
    const sql = await readFile(MIGRACION_ANONIMIZACION, 'utf8');
    const lista = /CHECK \(canal_revocacion IN \(([^)]*)\)\)/.exec(sql)?.[1] ?? '';

    expect(lista.split(',').map((valor) => valor.trim().replaceAll("'", ''))).toEqual([...CANALES_REVOCACION]);
  });
});
