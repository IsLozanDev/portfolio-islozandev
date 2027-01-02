import { PROBLEMAS_CONTRATO, verificarContrato } from '@vitrina/plataforma/eventos';
import { EventSchemaValidationError, type DeclaracionEvento, type DomainEvent } from '@vitrina/plataforma/kernel';
import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { DECLARACIONES_PLATAFORMA, registrarEsquemasPlataforma } from '../src/infrastructure/declaraciones-plataforma.js';
import { leerInstantanea } from '../src/infrastructure/instantanea-esquemas.archivo.js';

const RUTA_INSTANTANEA = new URL('../esquemas-registrados.json', import.meta.url);
const TIPO = 'tenant.creado';
const claveDe = ({ tipo, version }: DeclaracionEvento) => `${tipo}@${version}`;

const eventoDe = (eventType: string, schemaVersion: number): DomainEvent => ({
  eventType,
  aggregateType: 'tenant',
  aggregateId: '0193f3a0-0000-7000-8000-000000000001',
  aggregateVersion: 1,
  schemaVersion,
  payload: {},
  occurredAt: new Date('2026-12-18T15:00:00.000Z'),
});

describe('contrato de esquemas de evento (TR-RNF-117)', () => {
  let publicadas: DeclaracionEvento[];
  const declarada = (tipo: string): DeclaracionEvento => {
    const declaracion = DECLARACIONES_PLATAFORMA.find((candidata) => candidata.tipo === tipo);
    if (!declaracion) throw new Error(`Sin declaración de ${tipo}`);
    return declaracion;
  };

  beforeAll(async () => {
    publicadas = await leerInstantanea(RUTA_INSTANTANEA);
  });

  test('cada declaración del código está publicada idéntica en esquemas-registrados.json y es compatible con las anteriores', () => {
    // SIN_PUBLICAR: falta `pnpm eventos:instantanea`. DIFIERE: una versión publicada no se edita, se declara la siguiente.
    expect(verificarContrato(DECLARACIONES_PLATAFORMA, publicadas)).toEqual([]);
  });

  test('ningún tipo se declara dos veces con la misma versión', () => {
    const claves = DECLARACIONES_PLATAFORMA.map(claveDe);
    expect(claves.filter((clave, indice) => claves.indexOf(clave) !== indice)).toEqual([]);
  });

  test('falla si se edita el esquema de una versión de la instantánea', () => {
    const editada: DeclaracionEvento = { ...declarada(TIPO), esquema: { type: 'object', properties: {}, required: [] } };
    const declaraciones = DECLARACIONES_PLATAFORMA.map((declaracion) => (declaracion.tipo === TIPO ? editada : declaracion));

    expect(verificarContrato(declaraciones, publicadas)).toEqual([`${TIPO}@1 ${PROBLEMAS_CONTRATO.difiere}`]);
  });

  test('falla si falta una declaración en la instantánea', () => {
    const sinTenantCreado = publicadas.filter(({ tipo }) => tipo !== TIPO);

    expect(verificarContrato(DECLARACIONES_PLATAFORMA, sinTenantCreado)).toEqual([`${TIPO}@1 ${PROBLEMAS_CONTRATO.sinPublicar}`]);
  });

  test('falla si una versión nueva rompe compatibilidad con la publicada', () => {
    const v2SinCampos: DeclaracionEvento = { ...declarada(TIPO), version: 2, esquema: { type: 'object', properties: {}, required: [], additionalProperties: false } };

    const problemas = verificarContrato([...DECLARACIONES_PLATAFORMA, v2SinCampos], [...publicadas, v2SinCampos]);

    expect(problemas).toHaveLength(1);
    expect(problemas[0]).toMatch(new RegExp(`^${TIPO}@2 INCOMPATIBLE: .*CAMPO_OBLIGATORIO_ELIMINADO \\(contra v1\\)`));
  });
});

describe('registrarEsquemasPlataforma', () => {
  test('registra cada declaración de las trece libs, una sola vez', () => {
    const registradas: string[] = [];

    registrarEsquemasPlataforma({ register: (tipo, version) => registradas.push(`${tipo}@${version}`) });

    expect(registradas).toEqual(DECLARACIONES_PLATAFORMA.map(claveDe));
    expect(registradas).toEqual(expect.arrayContaining(['tenant.creado@1', 'rol.creado@1', 'parametro.cambiado@1', 'serie.creada@1', 'aud.integridad.rota@1', 'cpe.emitido@1']));
  });

  test('publicar con un schema_version sin esquema sigue fallando con EventSchemaValidationError', () => {
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasPlataforma(validador);

    expect(() => validador.validate(eventoDe(TIPO, 2))).toThrow(`No hay esquema registrado para ${TIPO}@2`);
    expect(() => validador.validate(eventoDe(TIPO, 2))).toThrow(EventSchemaValidationError);
    expect(() => validador.validate(eventoDe('tipo.sin_declarar', 1))).toThrow(EventSchemaValidationError);
  });
});
