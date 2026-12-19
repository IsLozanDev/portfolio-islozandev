import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { InMemoryEventSchemaValidator, KernelInfraModule } from '@vitrina/plataforma/kernel-infra';
import { ComprobarEsquemasAlArrancar } from '../src/application/comprobar-esquemas-al-arrancar.js';
import { ConsultarCatalogoEventos } from '../src/application/consultar-catalogo-eventos.js';
import type { PoliticaArranque } from '../src/application/modo-arranque.js';
import { RegistrarEsquemas } from '../src/application/registrar-esquemas.js';
import { SincronizarSuscripciones } from '../src/application/sincronizar-suscripciones.js';
import type { ModoArranqueEsquemas } from '../src/application/modo-arranque.js';
import { EventosModule } from '../src/eventos.module.js';
import { EsquemasRechazadosError, EsquemasSinRegistrarError, SuscripcionSinDeclararError } from '../src/domain/errores.js';
import { CatalogoEventosTypeOrm } from '../src/infrastructure/typeorm/catalogo-eventos.typeorm.js';
import { ENTIDADES_EVT, EsquemaEventoEntidad, SuscripcionEventoEntidad } from '../src/infrastructure/typeorm/entidades.js';
import { CITA_V1, CITA_V2, CITA_V3_SIN_PROFESIONAL, declarar, objeto } from './support/catalogo-en-memoria.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const CANCELADA_V1 = declarar('cita.cancelada', 1, objeto({ motivo: { type: 'string' } }));
const AGENDA = { tipo: 'cita.creada', consumidor: 'agenda' };
const AVISOS = { tipo: 'cita.cancelada', consumidor: 'avisos' };
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const ESTRICTA: PoliticaArranque = { modo: 'estricto', avisar: () => undefined };

describeConDb('catálogo de eventos con PostgreSQL 16 (spec 72)', () => {
  let base: TempDb;
  let dataSource: DataSource;
  let catalogo: CatalogoEventosTypeOrm;
  let registrar: RegistrarEsquemas;
  const versionesRegistradas = async () =>
    (await dataSource.getRepository(EsquemaEventoEntidad).find({ order: { eventType: 'ASC', schemaVersion: 'ASC' } })).map(({ eventType, schemaVersion }) => `${eventType}@${schemaVersion}`);
  const suscripcionesRegistradas = async () =>
    (await dataSource.getRepository(SuscripcionEventoEntidad).find({ order: { consumidor: 'ASC' } })).map(({ eventType, consumidor, proceso }) => ({ tipo: eventType, consumidor, proceso }));

  beforeAll(async () => {
    base = await createTempDb();
    dataSource = await new DataSource({ type: 'postgres', url: base.url, entities: ENTIDADES_EVT }).initialize();
    catalogo = new CatalogoEventosTypeOrm(dataSource);
    registrar = new RegistrarEsquemas(catalogo);
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await base?.drop();
  });

  test('registrar dos veces seguidas: la segunda informa 0 cambios (TR-RNF-120)', async () => {
    const declaraciones = [CITA_V1, CITA_V2];

    expect((await registrar.ejecutar({ declaraciones })).nuevas).toEqual(['cita.creada@1', 'cita.creada@2']);
    expect(await registrar.ejecutar({ declaraciones })).toEqual({ nuevas: [], sinCambio: 2, soloVerificado: false });
    expect(await versionesRegistradas()).toEqual(['cita.creada@1', 'cita.creada@2']);
  });

  test('el esquema vuelve de la base igual al declarado, con productor y publico', async () => {
    const [v1] = await catalogo.transaccion(({ esquemas }) => esquemas.listar({ tipo: 'cita.creada' }));

    expect(v1).toMatchObject({ tipo: 'cita.creada', version: 1, productor: 'PSI', publico: false, esquema: CITA_V1.esquema });
    expect(v1.registradoEn).toBeInstanceOf(Date);
  });

  test('una versión ya registrada con otro esquema, un hueco o una incompatibilidad fallan sin escribir nada', async () => {
    const v1Cambiada = declarar('cita.creada', 1, objeto({ fecha_hora: { type: 'string' } }));
    const conHueco = declarar('cita.cancelada', 2, CANCELADA_V1.esquema);

    await expect(registrar.ejecutar({ declaraciones: [v1Cambiada, CANCELADA_V1] })).rejects.toThrow('cita.creada@1 DIFIERE');
    await expect(registrar.ejecutar({ declaraciones: [conHueco] })).rejects.toThrow('cita.cancelada@2 HUECO_DE_VERSION');
    await expect(registrar.ejecutar({ declaraciones: [CANCELADA_V1, CITA_V3_SIN_PROFESIONAL] })).rejects.toThrow(EsquemasRechazadosError);
    expect(await versionesRegistradas()).toEqual(['cita.creada@1', 'cita.creada@2']);
  });

  test('con soloVerificar no escribe', async () => {
    expect(await registrar.ejecutar({ declaraciones: [CANCELADA_V1], soloVerificar: true })).toEqual({ nuevas: ['cita.cancelada@1'], sinCambio: 0, soloVerificado: true });
    expect(await versionesRegistradas()).toEqual(['cita.creada@1', 'cita.creada@2']);
  });

  test('la base no deja modificar ni borrar una versión registrada', async () => {
    const repositorio = dataSource.getRepository(EsquemaEventoEntidad);

    await expect(repositorio.update({ eventType: 'cita.creada', schemaVersion: 1 }, { publico: true })).rejects.toThrow(/solo inserción/);
    await expect(repositorio.delete({ eventType: 'cita.creada', schemaVersion: 1 })).rejects.toThrow(/solo inserción/);
  });

  test('una declaración que no está registrada o difiere detiene el arranque en modo estricto', async () => {
    const comprobar = new ComprobarEsquemasAlArrancar(catalogo, ESTRICTA);

    await expect(comprobar.ejecutar([CITA_V1, CITA_V2])).resolves.toBeUndefined();
    await expect(comprobar.ejecutar([CITA_V1, CANCELADA_V1])).rejects.toThrow(EsquemasSinRegistrarError);
  });

  test('en modo aviso arranca y deja el error', async () => {
    const avisos: string[] = [];
    const comprobar = new ComprobarEsquemasAlArrancar(catalogo, { modo: 'aviso', avisar: (mensaje) => avisos.push(mensaje) });

    await expect(comprobar.ejecutar([CANCELADA_V1])).resolves.toBeUndefined();
    expect(avisos).toEqual([expect.stringContaining('cita.cancelada@1')]);
  });

  test('la API con EventosModule.registrarApi no arranca en modo estricto si falta una declaración; en modo aviso arranca', async () => {
    const arrancar = async (declaraciones: DeclaracionEvento[], modo: ModoArranqueEsquemas) => {
      const modulo = await Test.createTestingModule({
        imports: [
          KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() }),
          // lazyConnect: el arranque no abre conexión con Redis.
          EventosModule.registrarApi({ dataSource, redisUrl: REDIS_URL, reintentos: { intentos: 8, esperaBaseMs: 10, esperaMaximaMs: 40 }, esquemas: { declaraciones, modo } }),
        ],
      }).compile();
      modulo.useLogger(false);
      try {
        await modulo.init();
      } finally {
        await modulo.close();
      }
    };

    await expect(arrancar([CITA_V1, CITA_V2], 'estricto')).resolves.toBeUndefined();
    await expect(arrancar([CITA_V1, CANCELADA_V1], 'estricto')).rejects.toThrow(EsquemasSinRegistrarError);
    await expect(arrancar([CITA_V1, CANCELADA_V1], 'aviso')).resolves.toBeUndefined();
  });

  test('las suscripciones del worker quedan en la tabla; quitar un consumidor y reiniciar borra su fila', async () => {
    await registrar.ejecutar({ declaraciones: [CANCELADA_V1] });
    const sincronizar = new SincronizarSuscripciones(catalogo, ESTRICTA);
    await sincronizar.ejecutar({ proceso: 'api', suscripciones: [{ tipo: 'cita.creada', consumidor: 'tablero' }], declaraciones: [] });

    expect(await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, AVISOS], declaraciones: [] })).toEqual({ agregadas: 2, borradas: 0 });
    expect(await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, AVISOS], declaraciones: [] })).toEqual({ agregadas: 0, borradas: 0 });
    expect(await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA], declaraciones: [] })).toEqual({ agregadas: 0, borradas: 1 });
    expect(await suscripcionesRegistradas()).toEqual([
      { ...AGENDA, proceso: 'worker' },
      { tipo: 'cita.creada', consumidor: 'tablero', proceso: 'api' },
    ]);
  });

  test('una suscripción a un tipo no declarado detiene el arranque en modo estricto y no escribe', async () => {
    const sincronizar = new SincronizarSuscripciones(catalogo, ESTRICTA);

    await expect(sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, { tipo: 'cita.anulada', consumidor: 'avisos' }], declaraciones: [] })).rejects.toThrow(SuscripcionSinDeclararError);
    expect((await suscripcionesRegistradas()).map(({ consumidor }) => consumidor)).toEqual(['agenda', 'tablero']);
  });

  test('la consulta devuelve cada tipo con productor, versiones y consumidores', async () => {
    const tipos = await new ConsultarCatalogoEventos(catalogo).listar({ productor: 'PSI' });

    expect(tipos.map(({ tipo, productor, versiones, consumidores }) => ({ tipo, productor, versiones: versiones.map(({ version }) => version), consumidores }))).toEqual([
      { tipo: 'cita.cancelada', productor: 'PSI', versiones: [1], consumidores: [] },
      { tipo: 'cita.creada', productor: 'PSI', versiones: [1, 2], consumidores: ['agenda', 'tablero'] },
    ]);
  });
});
