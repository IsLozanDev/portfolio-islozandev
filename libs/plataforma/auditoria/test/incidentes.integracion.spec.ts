import { InMemoryEventSchemaValidator, OutboxPublisher, SystemClock, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { AlertarPlazosIncidentes } from '../src/application/incidentes/alertar-plazos-incidentes.js';
import { CrearBorradorPorIntegridad } from '../src/application/incidentes/crear-borrador-por-integridad.js';
import { RegistrarIncidente } from '../src/application/incidentes/registrar-incidente.js';
import type { AuditoriaPort } from '../src/application/ports/auditoria.port.js';
import { registrarEsquemasAud } from '../src/infrastructure/event-schemas.js';
import { ContadorIncidentesTypeOrm } from '../src/infrastructure/typeorm/contador-incidentes.typeorm.js';
import { RepositorioIncidentesTypeOrm } from '../src/infrastructure/typeorm/repositorio-incidentes.typeorm.js';
import { UmbralesPendientesSql } from '../src/infrastructure/typeorm/umbrales-pendientes.sql.js';
import { crearEntornoAuditoria, type EntornoAuditoria } from './support/entorno.js';
import { TenantsAfectadosMemoria } from './support/incidentes-memoria.js';
import { describeConDb } from './support/temp-db.js';

const HORA = 3_600_000;
const REGISTROS_CONCURRENTES = 6;
const OPERADOR = uuidV7();
const SABORES = uuidV7();
const ANDINA = uuidV7();
const ANA = uuidV7();

describeConDb('Incidentes de seguridad de datos con PostgreSQL 16 (spec 63)', () => {
  let entorno: EntornoAuditoria;
  let auditoria: AuditoriaPort;
  let eventos: OutboxPublisher;
  let alertas: { mensaje: string; datos: Record<string, unknown> }[];
  const reloj = new SystemClock();
  const ids = { next: uuidV7 };
  const consultar = <T>(sql: string, parametros: unknown[] = []): Promise<T[]> => entorno.dataSource.query(sql, parametros);
  const repositorio = () => new RepositorioIncidentesTypeOrm(entorno.unidadDeTrabajo, entorno.contexto);
  const contador = () => new ContadorIncidentesTypeOrm(entorno.unidadDeTrabajo, entorno.contexto);

  beforeAll(async () => {
    entorno = await crearEntornoAuditoria();
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasAud(validador);
    eventos = new OutboxPublisher(entorno.unidadDeTrabajo, entorno.contexto, validador, ids);
    auditoria = { registrar: (entrada) => entorno.registrarEvento.ejecutar(entrada), registrarAccesoSensible: (entrada) => entorno.registrarAccesoSensible.ejecutar(entrada) };
    for (const [id, codigo] of [
      [OPERADOR, 'plataforma'],
      [SABORES, 'sabores'],
      [ANDINA, 'andina'],
    ]) {
      await consultar(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, $2, 'ACTIVO', 1)`, [id, codigo]);
    }
  });

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    alertas = [];
  });

  const registrarIncidente = () =>
    new RegistrarIncidente({
      unidadDeTrabajo: entorno.unidadDeTrabajo,
      contexto: entorno.contexto,
      reloj,
      ids,
      eventos,
      auditoria,
      verificador: { exigir: async () => undefined },
      repositorio: repositorio(),
      contador: contador(),
      tenantsAfectados: new TenantsAfectadosMemoria([SABORES, ANDINA].map((id) => ({ id, nombre: id, razonSocial: null, ruc: null }))),
    });

  const comoOperador = <T>(trabajo: () => Promise<T>) => entorno.contexto.run({ tenantId: OPERADOR, actorId: ANA }, trabajo);
  const outboxDe = (incidenteId: string) =>
    consultar<{ event_type: string; tenant_id: string; payload: Record<string, unknown> }>(
      'SELECT event_type, tenant_id, payload FROM sync.outbox WHERE aggregate_id = $1 ORDER BY seq',
      [incidenteId],
    );

  it('el registro guarda el incidente, sus tenants, vence_en generada, el evento en el outbox y la auditoría', async () => {
    const conocido = new Date(Date.now() - 2 * HORA);
    const incidente = await comoOperador(() =>
      registrarIncidente().ejecutar({ fechaConocimiento: conocido, descripcion: 'Acceso indebido', tenantsAfectados: [SABORES, ANDINA], categoriasDatos: ['CONTACTO'], titularesEstimados: 5, medidas: null }),
    );

    const [fila] = await consultar<{ estado: string; vence_en: Date; codigo: string }>('SELECT estado, vence_en, codigo FROM aud.incidente WHERE id = $1', [incidente.id]);
    expect(fila.estado).toBe('ABIERTO');
    expect(fila.codigo).toMatch(/^INC-\d{4}-\d{4}$/);
    expect(fila.vence_en.getTime() - conocido.getTime()).toBe(48 * HORA);
    expect((await consultar('SELECT tenant_afectado_id FROM aud.incidente_tenant WHERE incidente_id = $1 ORDER BY tenant_afectado_id', [incidente.id])).length).toBe(2);
    expect(await outboxDe(incidente.id)).toEqual([expect.objectContaining({ event_type: 'aud.incidente.registrado', tenant_id: OPERADOR })]);
    const auditadas = (await entorno.filas(OPERADOR)).filter((filaAuditoria) => filaAuditoria.entidad_id === incidente.id);
    expect(auditadas.map((filaAuditoria) => [filaAuditoria.accion, filaAuditoria.usuario_id])).toEqual([['aud.incidente.registrar', ANA]]);
    expect(JSON.stringify(auditadas[0].despues)).not.toContain('Acceso indebido');

    const releido = await comoOperador(() => entorno.unidadDeTrabajo.run(() => repositorio().porId(incidente.id)));
    expect(releido?.datos).toMatchObject({ tenantsAfectados: expect.arrayContaining([SABORES, ANDINA]), categoriasDatos: ['CONTACTO'], titularesEstimados: 5 });
  });

  it('registros concurrentes sacan códigos correlativos sin huecos ni repetidos', async () => {
    const antes = await consultar<{ ultimo: number }>('SELECT ultimo FROM aud.contador_incidente WHERE tenant_id = $1', [OPERADOR]);
    const inicio = antes[0]?.ultimo ?? 0;
    const registrados = await Promise.all(
      Array.from({ length: REGISTROS_CONCURRENTES }, () =>
        comoOperador(() => registrarIncidente().ejecutar({ fechaConocimiento: new Date(), descripcion: 'Concurrente', tenantsAfectados: [SABORES], categoriasDatos: [], titularesEstimados: null, medidas: null })),
      ),
    );
    const numeros = registrados.map((incidente) => Number(incidente.datos.codigo.slice(-4))).sort((a, b) => a - b);
    expect(numeros).toEqual(Array.from({ length: REGISTROS_CONCURRENTES }, (_, indice) => inicio + indice + 1));
  });

  it('aud.integridad.rota repetido crea un solo BORRADOR, en el tenant operador y sin plazo', async () => {
    const eventId = uuidV7();
    const crearBorrador = new CrearBorradorPorIntegridad({
      reloj,
      ids,
      auditoria,
      repositorio: repositorio(),
      contador: contador(),
      tenantOperador: { id: async () => OPERADOR },
      enTenant: (tenantId, trabajo) => entorno.unidadDeTrabajo.runEnTenant(tenantId, trabajo),
    });
    // Como EntregarEvento: en la transacción del tenant cuya cadena se rompió.
    const entregar = () =>
      entorno.contexto.run({ tenantId: SABORES }, () =>
        entorno.unidadDeTrabajo.run(() => crearBorrador.ejecutar({ eventId, tenantId: SABORES, payload: { numero_roto: '7', motivo: 'HASH', modo: 'INCREMENTAL', desde_numero: '1' } })),
      );
    await entregar();
    await entregar();

    const borradores = await consultar<{ id: string; tenant_id: string; estado: string; vence_en: Date | null }>(
      'SELECT id, tenant_id, estado, vence_en FROM aud.incidente WHERE evento_origen_id = $1',
      [eventId],
    );
    expect(borradores).toEqual([expect.objectContaining({ tenant_id: OPERADOR, estado: 'BORRADOR', vence_en: null })]);
    expect(await consultar('SELECT tenant_afectado_id FROM aud.incidente_tenant WHERE incidente_id = $1', [borradores[0].id])).toEqual([{ tenant_afectado_id: SABORES }]);
    expect((await entorno.filas(OPERADOR)).filter((fila) => fila.entidad_id === borradores[0].id).map((fila) => fila.accion)).toEqual(['aud.incidente.crear_borrador']);
  });

  it('a las 40 h sale una sola alerta «quedan 8 horas», crítica, aunque dos corridas se pisen', async () => {
    const incidente = await comoOperador(() =>
      registrarIncidente().ejecutar({ fechaConocimiento: new Date(Date.now() - 40.5 * HORA), descripcion: 'Por vencer', tenantsAfectados: [SABORES], categoriasDatos: [], titularesEstimados: null, medidas: null }),
    );
    // La de 24 h ya salió en una corrida anterior.
    await consultar('INSERT INTO aud.alerta_incidente (incidente_id, umbral_horas, emitida_en, tenant_id) VALUES ($1, 24, now(), $2)', [incidente.id, OPERADOR]);
    const alertar = new AlertarPlazosIncidentes({
      unidadDeTrabajo: entorno.unidadDeTrabajo,
      contexto: entorno.contexto,
      reloj,
      eventos,
      repositorio: repositorio(),
      umbrales: new UmbralesPendientesSql(entorno.dataSource),
      informar: () => undefined,
      avisar: () => undefined,
      alertar: (mensaje, datos) => alertas.push({ mensaje, datos }),
    });

    await Promise.all([alertar.ejecutar(), alertar.ejecutar()]);
    await alertar.ejecutar();

    const porVencer = (await outboxDe(incidente.id)).filter((evento) => evento.event_type === 'aud.incidente.por_vencer');
    expect(porVencer.map((evento) => evento.payload.umbral_horas)).toEqual([40]);
    expect(await consultar('SELECT umbral_horas FROM aud.alerta_incidente WHERE incidente_id = $1 ORDER BY umbral_horas', [incidente.id])).toEqual([
      { umbral_horas: 24 },
      { umbral_horas: 40 },
    ]);
    expect(alertas.filter((alerta) => alerta.datos.incidente_id === incidente.id)).toEqual([
      { mensaje: 'aud.incidente.por_vencer', datos: expect.objectContaining({ umbral_horas: 40, tenant_id: OPERADOR }) },
    ]);
  });
});
