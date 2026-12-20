import { EventSchemaValidationError, type DomainEvent } from '@vitrina/plataforma/kernel';
import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { AnalizarArchivo } from '../src/application/analizar-archivo.js';
import { ConfirmarCarga } from '../src/application/confirmar-carga.js';
import { ConfirmarVersion } from '../src/application/confirmar-version.js';
import { MarcarVersionVigente } from '../src/application/marcar-version-vigente.js';
import { SolicitarCarga } from '../src/application/solicitar-carga.js';
import { SolicitarVersion } from '../src/application/solicitar-version.js';
import { EVENTOS_ARC, VERSION_ESQUEMA_ARC } from '../src/domain/eventos-arc.js';
import { DECLARACIONES_ARC, registrarEsquemasArc } from '../src/infrastructure/event-schemas.js';
import { pdf, texto } from './support/contenidos.js';
import { crearDobles } from './support/dobles.js';

// Partida en dos para que el antivirus de la máquina no ponga este archivo en cuarentena.
const CADENA_EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD', '-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
const NOMBRE_CON_DATOS_PERSONALES = 'dni-juana-quispe-45781236.pdf';

describe('eventos de archivos', () => {
  let validador: InMemoryEventSchemaValidator;

  beforeEach(() => {
    validador = new InMemoryEventSchemaValidator();
    registrarEsquemasArc(validador);
  });

  /** Un PDF limpio y otro con la firma EICAR, cargados y analizados. */
  async function eventosDeDosAnalisis(): Promise<DomainEvent[]> {
    const dobles = crearDobles();
    for (const contenido of [pdf(), Uint8Array.from([...pdf(), ...texto(CADENA_EICAR)])]) {
      const solicitada = await new SolicitarCarga(dobles).ejecutar({
        categoria: 'DOCUMENTO',
        nombreOriginal: NOMBRE_CON_DATOS_PERSONALES,
        tamano: contenido.byteLength,
        mime: 'application/pdf',
        entidadTipo: 'PRUEBA_SENSIBLE',
        entidadId: 'E-1',
      });
      dobles.almacen.subirConUrl(solicitada.carga.url, contenido);
      await new ConfirmarCarga(dobles).ejecutar(solicitada.archivoId);
    }
    for (const trabajo of dobles.cola.tomarTodos()) await new AnalizarArchivo(dobles).ejecutar(trabajo);
    return dobles.publicador.eventos;
  }

  it('cada evento de EVENTOS_ARC tiene esquema en la versión inicial y en la vigente', () => {
    const claves = DECLARACIONES_ARC.map((declaracion) => `${declaracion.tipo}@${declaracion.version}`).sort();
    const esperadas = Object.values(EVENTOS_ARC).flatMap((tipo) => [`${tipo}@1`, `${tipo}@${VERSION_ESQUEMA_ARC}`]);

    expect(claves).toEqual(esperadas.sort());
  });

  it('la versión vigente admite CMS_IMAGEN y la inicial, publicada sin ella, no (spec 84)', () => {
    const disponible = (schemaVersion: number): DomainEvent => ({
      eventType: EVENTOS_ARC.disponible,
      aggregateType: 'archivo',
      aggregateId: '0193f3a0-0000-7000-8000-000000000001',
      aggregateVersion: 1,
      schemaVersion,
      payload: {
        archivo_id: '0193f3a0-0000-7000-8000-000000000001',
        categoria: 'CMS_IMAGEN',
        entidad_tipo: 'CMS_PAGINA',
        entidad_id: '0193f3a0-0000-7000-8000-000000000002',
        version: 1,
        hash_sha256: 'a'.repeat(64),
        bytes: 1024,
        mime_real: 'image/webp',
      },
      occurredAt: new Date(),
    });

    expect(() => validador.validate(disponible(VERSION_ESQUEMA_ARC))).not.toThrow();
    expect(() => validador.validate(disponible(1))).toThrow(EventSchemaValidationError);
  });

  it('los eventos que publica el análisis cumplen su esquema', async () => {
    const eventos = await eventosDeDosAnalisis();

    expect(eventos.map((evento) => evento.eventType)).toEqual(['archivo.disponible', 'archivo.en_cuarentena']);
    for (const evento of eventos) expect(() => validador.validate(evento)).not.toThrow();
  });

  it('ningún payload lleva el nombre original', async () => {
    const payloads = JSON.stringify((await eventosDeDosAnalisis()).map((evento) => evento.payload));

    for (const dato of ['juana', 'quispe', '45781236', '.pdf']) expect(payloads).not.toContain(dato);
  });

  it('los eventos de versiones (creada, en cuarentena y vigente cambiada) cumplen su esquema (spec 35)', async () => {
    const dobles = crearDobles();
    const procesar = async () => {
      for (const trabajo of dobles.cola.tomarTodos()) await new AnalizarArchivo(dobles).ejecutar(trabajo);
    };
    const solicitada = await new SolicitarCarga(dobles).ejecutar({
      categoria: 'DOCUMENTO',
      nombreOriginal: NOMBRE_CON_DATOS_PERSONALES,
      tamano: pdf().byteLength,
      mime: 'application/pdf',
      entidadTipo: 'PRUEBA_SENSIBLE',
      entidadId: 'E-1',
    });
    dobles.almacen.subirConUrl(solicitada.carga.url, pdf());
    await new ConfirmarCarga(dobles).ejecutar(solicitada.archivoId);
    await procesar();
    for (const contenido of [Uint8Array.from([...pdf(), ...texto('% v2\n')]), Uint8Array.from([...pdf(), ...texto(CADENA_EICAR)])]) {
      const { numero, carga } = await new SolicitarVersion(dobles).ejecutar({
        archivoId: solicitada.archivoId,
        tamano: contenido.byteLength,
        mime: 'application/pdf',
      });
      dobles.almacen.subirConUrl(carga.url, contenido);
      await new ConfirmarVersion(dobles).ejecutar(solicitada.archivoId, numero);
      await procesar();
    }
    await new MarcarVersionVigente(dobles).ejecutar(solicitada.archivoId, 1);

    const deVersiones = dobles.publicador.eventos.slice(1);

    expect(deVersiones.map((evento) => evento.eventType)).toEqual([
      EVENTOS_ARC.versionCreada,
      EVENTOS_ARC.enCuarentena,
      EVENTOS_ARC.versionVigenteCambiada,
    ]);
    for (const evento of deVersiones) expect(() => validador.validate(evento)).not.toThrow();
    expect(JSON.stringify(deVersiones.map((evento) => evento.payload))).not.toContain('juana');
  });

  it('el esquema rechaza un payload con el nombre original', async () => {
    const [disponible] = await eventosDeDosAnalisis();
    const conNombre = { ...disponible, payload: { ...(disponible?.payload as object), nombre_original: NOMBRE_CON_DATOS_PERSONALES } };

    expect(() => validador.validate(conNombre as DomainEvent)).toThrow(EventSchemaValidationError);
  });
});
