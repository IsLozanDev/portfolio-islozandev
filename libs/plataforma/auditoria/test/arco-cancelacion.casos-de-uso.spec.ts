import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import type { DependenciasArco } from '../src/application/arco/dependencias-arco.js';
import { DecidirSolicitudArco } from '../src/application/arco/decidir-solicitud-arco.js';
import { EjecutarCancelacionArco, EVENTO_LOG_EJECUTOR_FALLIDO } from '../src/application/arco/ejecutar-cancelacion-arco.js';
import { IniciarAtencionArco } from '../src/application/arco/iniciar-atencion-arco.js';
import { RecolectarAportesArco } from '../src/application/arco/recolectar-aportes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import { ResponderSolicitudArco } from '../src/application/arco/responder-solicitud-arco.js';
import { CANCELACION_CON_ERROR } from '../src/domain/arco/cancelacion-arco.js';
import type { DecisionArco } from '../src/domain/arco/decision-arco.js';
import type { DerechoArco } from '../src/domain/arco/derechos-arco.js';
import { CancelacionNoConfirmadaError, ConflictoVersionArcoError, TransicionArcoInvalidaError } from '../src/domain/arco/errores-arco.js';
import { registrarEsquemasAud } from '../src/infrastructure/event-schemas.js';
import {
  AlmacenCompiladoMemoria,
  CalendarioMemoria,
  CorreoTitularMemoria,
  DocumentosMemoria,
  EjecutorMemoria,
  PlazosMemoria,
  PUNTO_DE_RETORNO_DIRECTO,
  RepositorioAportesMemoria,
  RepositorioCancelacionMemoria,
  RepositorioSolicitudesArcoMemoria,
  TitularesMemoria,
} from './support/arco-memoria.js';
import { AuditoriaMemoria, ContadorMemoria, PublicadorMemoria } from './support/incidentes-memoria.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const JUANA = '0193f3a0-0000-7000-8000-000000000777';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a068';
const ARCHIVO = '0193f3a0-0000-7000-8000-00000000f068';
const FUNDAMENTO = 'Se verificó la identidad del titular y corresponde cancelar sus datos.';
const RECEPCION = new Date('2026-10-12T15:00:00Z');
const EJECUCION = new Date('2026-10-20T15:00:00Z');
const REINTENTO = new Date('2026-10-21T15:00:00Z');
const CORREO_TITULAR = 'juana@correo.pe';

describe('ejecución de la cancelación ARCO (spec 68, TR-RF-090)', () => {
  let ahora: Date;
  let repositorio: RepositorioSolicitudesArcoMemoria;
  let cancelaciones: RepositorioCancelacionMemoria;
  let auditoria: AuditoriaMemoria;
  let eventos: PublicadorMemoria;
  let documentos: DocumentosMemoria;
  let titulares: TitularesMemoria;
  let per: EjecutorMemoria;
  let not: EjecutorMemoria;
  let fe: EjecutorMemoria;
  let avisos: { mensaje: string; datos: Record<string, unknown> }[];
  let correo: CorreoTitularMemoria;

  const dependencias = (): DependenciasArco => ({
    unidadDeTrabajo: { run: (trabajo) => trabajo() },
    contexto: { current: () => ({ tenantId: TENANT, actorId: ANA }), run: (_alcance, trabajo) => trabajo() },
    reloj: { now: () => ahora },
    eventos,
    auditoria,
    repositorio,
  });
  const version = () => repositorio.guardadas.get(SOLICITUD)?.version ?? 0;
  const cancelar = (confirmado = true) =>
    new EjecutarCancelacionArco({
      ...dependencias(),
      ejecutores: [per, not, fe],
      cancelaciones,
      puntoDeRetorno: PUNTO_DE_RETORNO_DIRECTO,
      avisar: (mensaje, datos) => avisos.push({ mensaje, datos }),
    }).ejecutar({ id: SOLICITUD, version: version(), confirmado });
  const resultados = async () => (await cancelaciones.deSolicitud(SOLICITUD)).map(({ ejecutor, resultado, intentos }) => [ejecutor, resultado, intentos]);

  /** Registrada, en atención y decidida: con PROCEDE queda EN_EJECUCION. */
  async function enEjecucion(derecho: DerechoArco = 'CANCELACION', decision: DecisionArco = 'PROCEDE'): Promise<void> {
    documentos.disponible(ARCHIVO, SOLICITUD);
    await new RegistrarSolicitudArco({ ...dependencias(), contador: new ContadorMemoria(), documentos, titulares, plazos: new PlazosMemoria(), calendario: new CalendarioMemoria() }).ejecutar({
      id: SOLICITUD,
      derecho,
      descripcion: 'Quiero que borren mis datos',
      canal: 'CORREO',
      recibidaEn: '2026-10-12',
      titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: CORREO_TITULAR },
      documentoArchivoId: ARCHIVO,
    });
    await new IniciarAtencionArco({
      ...dependencias(),
      recolector: new RecolectarAportesArco({ aportantes: [], aportes: new RepositorioAportesMemoria(), puntoDeRetorno: PUNTO_DE_RETORNO_DIRECTO, avisar: () => undefined }),
    }).ejecutar({ id: SOLICITUD, version: version() });
    await new DecidirSolicitudArco({ ...dependencias(), correo, ids: { next: () => 'clave' } }).ejecutar({
      id: SOLICITUD,
      version: version(),
      decision,
      fundamento: FUNDAMENTO,
      confirmado: true,
    });
    eventos.eventos.length = 0;
    auditoria.entradas.length = 0;
    correo.enviados.clear();
    ahora = EJECUCION;
  }

  beforeEach(() => {
    ahora = RECEPCION;
    repositorio = new RepositorioSolicitudesArcoMemoria();
    cancelaciones = new RepositorioCancelacionMemoria();
    auditoria = new AuditoriaMemoria();
    eventos = new PublicadorMemoria();
    documentos = new DocumentosMemoria();
    titulares = new TitularesMemoria();
    titulares.personas.set('DNI:45678912', JUANA);
    per = new EjecutorMemoria('PER', { resultado: 'ANONIMIZADO', detalle: { personas: 1, contactos: 2, direcciones: 1, consentimientos_revocados: 3 } });
    not = new EjecutorMemoria('NOT', { resultado: 'ANONIMIZADO', detalle: { mensajes: 2 } });
    fe = new EjecutorMemoria('FE', { resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes: 3 } });
    avisos = [];
    correo = new CorreoTitularMemoria();
  });

  it('TR-CA-221 adaptado: corre PER, NOT y FE con el titular, guarda cada resultado y deja la solicitud ejecutada', async () => {
    await enEjecucion();

    const solicitud = await cancelar();

    expect(solicitud.datos.atencion.ejecutadaEn).toEqual(EJECUCION);
    expect(solicitud.datos.estado).toBe('EN_EJECUCION');
    expect(await resultados()).toEqual([
      ['FE', 'BLOQUEADO_LEGAL', 1],
      ['NOT', 'ANONIMIZADO', 1],
      ['PER', 'ANONIMIZADO', 1],
    ]);
    expect((await cancelaciones.deSolicitud(SOLICITUD)).find(({ ejecutor }) => ejecutor === 'FE')).toMatchObject({ detalle: { comprobantes: 3 }, ejecutadoEn: EJECUCION });
    expect(per.titulares).toEqual([{ personaTitularId: JUANA, tipoDocumento: 'DNI', numeroDocumento: '45678912', correo: CORREO_TITULAR, hasta: EJECUCION }]);
  });

  it('publica persona.cancelacion_aprobada sin datos del titular, que cumple su esquema', async () => {
    await enEjecucion();

    await cancelar();

    const [evento] = eventos.eventos;
    expect(eventos.eventos.map(({ eventType }) => eventType)).toEqual(['persona.cancelacion_aprobada']);
    expect(evento.payload).toEqual({ solicitud_id: SOLICITUD, numero: expect.stringMatching(/^ARCO-2026-\d{5}$/), persona_titular_id: JUANA });
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasAud(validador);
    expect(() => validador.validate(evento)).not.toThrow();
  });

  it('TR-RN-028: la auditoría lleva ejecutores, resultados y conteos, sin datos del titular', async () => {
    await enEjecucion();

    await cancelar();

    const [entrada] = auditoria.entradas;
    expect(entrada).toMatchObject({ accion: 'aud.arco.ejecutar_cancelacion', entidadTipo: 'solicitud_arco', entidadId: SOLICITUD });
    expect((entrada.despues as { cancelacion: unknown }).cancelacion).toEqual([
      { ejecutor: 'PER', resultado: 'ANONIMIZADO', detalle: { personas: 1, contactos: 2, direcciones: 1, consentimientos_revocados: 3 }, intentos: 1 },
      { ejecutor: 'NOT', resultado: 'ANONIMIZADO', detalle: { mensajes: 2 }, intentos: 1 },
      { ejecutor: 'FE', resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes: 3 }, intentos: 1 },
    ]);
  });

  it('un ejecutor que falla queda en ERROR sin tumbar a los demás; la solicitud sigue sin ejecutar', async () => {
    await enEjecucion();
    not.fallo = new TypeError('fallo de base');

    const solicitud = await cancelar();

    expect(solicitud.datos.atencion.ejecutadaEn).toBeNull();
    expect(await resultados()).toEqual([
      ['FE', 'BLOQUEADO_LEGAL', 1],
      ['NOT', 'ERROR', 1],
      ['PER', 'ANONIMIZADO', 1],
    ]);
    expect(avisos).toEqual([{ mensaje: EVENTO_LOG_EJECUTOR_FALLIDO, datos: { solicitud_id: SOLICITUD, ejecutor: 'NOT', error: 'TypeError' } }]);
  });

  it('el reintento corre solo el que quedó en ERROR, no vuelve a publicar el evento y completa la ejecución', async () => {
    await enEjecucion();
    not.resultado = CANCELACION_CON_ERROR;
    await cancelar();
    not.resultado = { resultado: 'ANONIMIZADO', detalle: { mensajes: 600 } };
    eventos.eventos.length = 0;
    ahora = REINTENTO;

    const solicitud = await cancelar();

    expect([per.titulares.length, not.titulares.length, fe.titulares.length]).toEqual([1, 2, 1]);
    expect(await resultados()).toEqual([
      ['FE', 'BLOQUEADO_LEGAL', 1],
      ['NOT', 'ANONIMIZADO', 2],
      ['PER', 'ANONIMIZADO', 1],
    ]);
    expect(solicitud.datos.atencion.ejecutadaEn).toEqual(REINTENTO);
    expect(eventos.eventos).toEqual([]);
  });

  it('TR-RNF-021: sin confirmar responde 422 y no corre ningún ejecutor', async () => {
    await enEjecucion();

    await expect(cancelar(false)).rejects.toBeInstanceOf(CancelacionNoConfirmadaError);
    expect(per.titulares).toEqual([]);
  });

  it('409 si ya se ejecutó, si la versión no es la leída o si no es una cancelación procedente', async () => {
    await enEjecucion();
    await cancelar();
    await expect(cancelar()).rejects.toBeInstanceOf(TransicionArcoInvalidaError);

    const ejecutor = new EjecutarCancelacionArco({ ...dependencias(), ejecutores: [per], cancelaciones, puntoDeRetorno: PUNTO_DE_RETORNO_DIRECTO, avisar: () => undefined });
    await expect(ejecutor.ejecutar({ id: SOLICITUD, version: version() - 1, confirmado: true })).rejects.toBeInstanceOf(ConflictoVersionArcoError);
  });

  describe('respuesta al titular', () => {
    const responder = () =>
      new ResponderSolicitudArco({
        ...dependencias(),
        correo,
        ids: { next: () => 'clave-respuesta' },
        aportes: new RepositorioAportesMemoria(),
        almacen: new AlmacenCompiladoMemoria([]),
        cancelaciones,
      }).ejecutar({ id: SOLICITUD, version: version() });

    it('una cancelación ejecutada responde con ARCO_CANCELACION_EJECUTADA y el resultado por sistema, sin compilado', async () => {
      await enEjecucion();
      await cancelar();

      const respondida = await responder();

      expect(respondida.datos).toMatchObject({ estado: 'RESPONDIDA', atencion: { compiladoArchivoId: null } });
      expect([...correo.enviados.values()]).toEqual([
        expect.objectContaining({
          plantilla: 'ARCO_CANCELACION_EJECUTADA',
          correo: CORREO_TITULAR,
          adjuntos: [],
          variables: {
            numero: respondida.datos.numero,
            resultado: 'procede',
            fundamento: FUNDAMENTO,
            sistemas: 'Personas: anonimizado. Notificaciones: anonimizado. Facturación: 3 comprobantes conservados por obligación legal.',
          },
        }),
      ]);
    });

    it('sin datos en un sistema lo dice; con un ejecutor en ERROR no se responde (409 EJECUCION_PENDIENTE)', async () => {
      await enEjecucion();
      not.resultado = { resultado: 'SIN_DATOS', detalle: null };
      fe.fallo = new Error('FE caído');
      await cancelar();

      await expect(responder()).rejects.toMatchObject({ code: 'EJECUCION_PENDIENTE' });

      fe.fallo = null;
      await cancelar();
      await responder();
      expect([...correo.enviados.values()][0].variables.sistemas).toBe(
        'Personas: anonimizado. Notificaciones: no tenía datos tuyos. Facturación: 3 comprobantes conservados por obligación legal.',
      );
    });
  });

  it('una RECTIFICACION en ejecución no se cancela', async () => {
    await enEjecucion('RECTIFICACION');

    await expect(cancelar()).rejects.toBeInstanceOf(TransicionArcoInvalidaError);
    expect(await resultados()).toEqual([]);
  });
});
