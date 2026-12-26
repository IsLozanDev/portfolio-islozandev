import 'reflect-metadata';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { EventPublisher, TenantContext } from '@vitrina/plataforma/kernel';
import { EVENT_PUBLISHER, InMemoryEventSchemaValidator, KernelInfraModule, SystemClock, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { AnonimizarMensajesDePersona } from '../src/application/anonimizar-mensajes-de-persona.js';
import { EnviarNotificacion } from '../src/application/enviar-notificacion.js';
import { RegistrarBaja } from '../src/application/preferencias/registrar-baja.js';
import { ServicioAnonimizacionMensajes } from '../src/application/servicio-anonimizacion-mensajes.js';
import { vencimientoEnlace } from '../src/domain/enlace-preferencias.js';
import { FirmadorEnlaceHmac } from '../src/infrastructure/crypto/firmador-enlace.hmac.js';
import { registrarEsquemasNot } from '../src/infrastructure/event-schemas.js';
import { AnonimizadorMensajesTypeOrm } from '../src/infrastructure/typeorm/anonimizador-mensajes.typeorm.js';
import { RepositorioBajasTypeOrm } from '../src/infrastructure/typeorm/bajas.repositorio.js';
import { RepositorioContactosInvalidosTypeOrm } from '../src/infrastructure/typeorm/contactos-invalidos.repositorio.js';
import { ENTIDADES_NOT } from '../src/infrastructure/typeorm/entidades.js';
import { RepositorioMensajesTypeOrm } from '../src/infrastructure/typeorm/mensajes.repositorio.js';
import { RepositorioPlantillasTypeOrm } from '../src/infrastructure/typeorm/plantillas.repositorio.js';
import { CLAVE_ENLACE_PRUEBA, ConsentimientosMemoria, PersonasMemoria, registro, URL_PREFERENCIAS_PRUEBA } from './support/dobles.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const CORREO_TITULAR = 'juana@ejemplo.pe';
const CORREO_OTRA = 'rosa@ejemplo.pe';
const hashDe = (correo: string) => `sha256:${correo}`;

interface FilaMensaje {
  id: string;
  destino: string;
  destino_hash: string;
  asunto: string;
  cuerpo: string;
  estado: string;
  persona_id: string | null;
  version: number;
}

describeConDb('Anonimización de mensajes con TypeORM (spec 68, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: TenantContext;
  let personas: PersonasMemoria;
  let enviar: EnviarNotificacion;
  let registrarBaja: RegistrarBaja;
  let anonimizacion: ServicioAnonimizacionMensajes;
  const firmador = new FirmadorEnlaceHmac(CLAVE_ENLACE_PRUEBA);

  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> => contexto.run({ tenantId }, trabajo);
  const enviarA = (tenantId: string, destinatario: { personaId: string } | { correo: string }) =>
    enTenant(tenantId, () =>
      enviar.enviar({
        plantilla: 'PRUEBA_CORREO',
        destinatario,
        variables: { nombre: 'Juana', producto: 'SazónPOS' },
        finalidad: 'TRANSACCIONAL',
        claveIdempotencia: uuidV7(),
      }),
    );
  const mensajesDe = (tenantId: string): Promise<FilaMensaje[]> =>
    dataSource.query(
      'SELECT id, destino, destino_hash, asunto, cuerpo, estado, persona_id, version FROM ntf.mensaje WHERE tenant_id = $1 ORDER BY creado_en, id',
      [tenantId],
    );

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_NOT });
    await dataSource.initialize();
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasNot(validador);

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: validador })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    const unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    const reloj = new SystemClock();
    const ids = { next: uuidV7 };
    const mensajes = new RepositorioMensajesTypeOrm(unidadDeTrabajo, contexto);
    const bajas = new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto);
    const consentimientos = new ConsentimientosMemoria(contexto);
    personas = new PersonasMemoria();
    enviar = new EnviarNotificacion({
      unidadDeTrabajo,
      contexto,
      reloj,
      ids,
      publicador: app.get<EventPublisher>(EVENT_PUBLISHER),
      mensajes,
      plantillas: new RepositorioPlantillasTypeOrm(unidadDeTrabajo, contexto),
      contactosInvalidos: new RepositorioContactosInvalidosTypeOrm(unidadDeTrabajo, contexto),
      bajas,
      enlacePreferencias: { firmador, urlBase: URL_PREFERENCIAS_PRUEBA },
      avisar: () => undefined,
      personas,
      consentimientos,
      hashearDestino: hashDe,
      zonaHoraria: 'America/Lima',
    });
    registrarBaja = new RegistrarBaja({ unidadDeTrabajo, contexto, reloj, ids, mensajes, bajas, consentimientos, firmador, informar: registro() });
    anonimizacion = new ServicioAnonimizacionMensajes(
      new AnonimizarMensajesDePersona({ unidadDeTrabajo, anonimizador: new AnonimizadorMensajesTypeOrm(unidadDeTrabajo, contexto) }),
      hashDe,
    );
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('anonimiza los mensajes de la persona y de su correo; los de otra persona, otro tenant y los posteriores no cambian', async () => {
    const tenantId = uuidV7();
    const otroTenant = uuidV7();
    const titular = uuidV7();
    const otra = uuidV7();
    personas.correos.set(titular, [{ valor: CORREO_TITULAR, principal: true }]);
    personas.correos.set(otra, [{ valor: CORREO_OTRA, principal: true }]);
    await enviarA(tenantId, { personaId: titular });
    await enviarA(tenantId, { correo: ' Juana@Ejemplo.pe ' });
    await enviarA(tenantId, { personaId: otra });
    await enviarA(otroTenant, { personaId: titular });
    const hasta = new Date();
    const antes = await mensajesDe(tenantId);

    const resultado = await enTenant(tenantId, () => anonimizacion.anonimizar({ personaId: titular, correo: 'JUANA@ejemplo.pe', hasta }));
    await enviarA(tenantId, { personaId: titular });

    expect(resultado).toEqual({ mensajes: 2, pendientes: false });
    const [primero, segundo, deOtra, posterior] = await mensajesDe(tenantId);
    for (const [anonimizado, original] of [[primero, antes[0]], [segundo, antes[1]]] as const) {
      expect(anonimizado).toMatchObject({ destino: 'anonimizado', asunto: 'Mensaje anonimizado', cuerpo: 'anonimizado', estado: original.estado, persona_id: original.persona_id, version: original.version + 1 });
      expect(anonimizado.destino_hash).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(primero.destino_hash).not.toBe(segundo.destino_hash);
    expect(deOtra).toEqual(antes[2]);
    expect(posterior).toMatchObject({ destino: CORREO_TITULAR, persona_id: titular });
    expect(await mensajesDe(otroTenant)).toEqual([expect.objectContaining({ destino: CORREO_TITULAR })]);
  });

  it('la baja del titular conserva su hash y repetir no vuelve a tocar nada', async () => {
    const tenantId = uuidV7();
    const titular = uuidV7();
    personas.correos.set(titular, [{ valor: CORREO_TITULAR, principal: true }]);
    await enviarA(tenantId, { personaId: titular });
    const token = firmador.firmar({ tenantId, canal: 'CORREO', destinoHash: hashDe(CORREO_TITULAR), venceEn: vencimientoEnlace(new Date()) });
    await registrarBaja.ejecutar(token, 'CANAL');
    const hasta = new Date();

    await enTenant(tenantId, () => anonimizacion.anonimizar({ personaId: titular, correo: CORREO_TITULAR, hasta }));
    const repetida = await enTenant(tenantId, () => anonimizacion.anonimizar({ personaId: titular, correo: CORREO_TITULAR, hasta }));

    expect(repetida).toEqual({ mensajes: 0, pendientes: false });
    const bajas: { destino_hash: string }[] = await dataSource.query('SELECT destino_hash FROM ntf.baja WHERE tenant_id = $1', [tenantId]);
    expect(bajas).toEqual([{ destino_hash: hashDe(CORREO_TITULAR) }]);
    expect((await enviarA(tenantId, { personaId: titular })).estado).toBe('DESCARTADO');
  });
});
