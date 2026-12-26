import { InMemoryEventSchemaValidator, OutboxPublisher, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { AlertarPlazosArco } from '../src/application/arco/alertar-plazos-arco.js';
import { ListarSolicitudesArco } from '../src/application/arco/listar-solicitudes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import type { AuditoriaPort } from '../src/application/ports/auditoria.port.js';
import { SolicitudArcoDistintaError } from '../src/domain/arco/errores-arco.js';
import type { PedidoArco } from '../src/domain/arco/solicitud-arco.js';
import { registrarEsquemasAud } from '../src/infrastructure/event-schemas.js';
import { ArcoPorAlertarSql } from '../src/infrastructure/typeorm/arco-por-alertar.sql.js';
import { ContadorArcoTypeOrm } from '../src/infrastructure/typeorm/contador-arco.typeorm.js';
import { RepositorioSolicitudesArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-solicitudes-arco.typeorm.js';
import { CalendarioMemoria, DocumentosMemoria, PlazosMemoria, TitularesMemoria } from './support/arco-memoria.js';
import { crearEntornoAuditoria, type EntornoAuditoria } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

const REGISTROS_CONCURRENTES = 6;
const SABORES = uuidV7();
const ANDINA = uuidV7();
const ANA = uuidV7();
// Lunes 12/10/2026 a las 10:00 de Lima.
const RECEPCION = new Date('2026-10-12T15:00:00Z');
/** Un instante a las 08:00 de Lima del día dado: la tarea corre a las 07:00. */
const enLima = (fecha: string) => new Date(`${fecha}T13:00:00Z`);

interface FilaOutbox {
  event_type: string;
  tenant_id: string;
  payload: Record<string, unknown>;
}

describeConDb('Solicitudes ARCO con PostgreSQL 16 (spec 64)', () => {
  let entorno: EntornoAuditoria;
  let auditoria: AuditoriaPort;
  let eventos: OutboxPublisher;
  let documentos: DocumentosMemoria;
  let ahora: Date;
  const reloj = { now: () => ahora };
  const calendario = new CalendarioMemoria();
  const consultar = <T>(sql: string, parametros: unknown[] = []): Promise<T[]> => entorno.dataSource.query(sql, parametros);
  const repositorio = () => new RepositorioSolicitudesArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto);
  const enTenant = <T>(tenantId: string, trabajo: () => Promise<T>) => entorno.contexto.run({ tenantId, actorId: ANA }, trabajo);
  const outboxDe = (solicitudId: string) =>
    consultar<FilaOutbox>('SELECT event_type, tenant_id, payload FROM sync.outbox WHERE aggregate_id = $1 ORDER BY seq', [solicitudId]);

  const registrador = (auditoriaUsada: AuditoriaPort = auditoria) =>
    new RegistrarSolicitudArco({
      unidadDeTrabajo: entorno.unidadDeTrabajo,
      contexto: entorno.contexto,
      reloj,
      eventos,
      auditoria: auditoriaUsada,
      repositorio: repositorio(),
      contador: new ContadorArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto),
      documentos,
      titulares: new TitularesMemoria(),
      plazos: new PlazosMemoria(),
      calendario,
    });

  /** Un pedido nuevo con su documento ya DISPONIBLE en ARC. */
  const pedidoNuevo = (cambios: Partial<PedidoArco> = {}): PedidoArco => {
    const id = uuidV7();
    const documentoArchivoId = uuidV7();
    documentos.disponible(documentoArchivoId, id);
    return {
      id,
      derecho: 'ACCESO',
      descripcion: 'Quiero saber qué datos míos guardan',
      canal: 'CORREO',
      recibidaEn: '2026-10-12',
      titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
      documentoArchivoId,
      ...cambios,
    };
  };

  beforeAll(async () => {
    entorno = await crearEntornoAuditoria();
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasAud(validador);
    eventos = new OutboxPublisher(entorno.unidadDeTrabajo, entorno.contexto, validador, { next: uuidV7 });
    auditoria = { registrar: (entrada) => entorno.registrarEvento.ejecutar(entrada), registrarAccesoSensible: (entrada) => entorno.registrarAccesoSensible.ejecutar(entrada) };
    documentos = new DocumentosMemoria();
  });

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    ahora = RECEPCION;
  });

  it('TR-CA-217: guarda la solicitud con su plazo, arco.solicitado en el outbox y la auditoría sin datos del titular', async () => {
    const pedido = pedidoNuevo();
    const solicitud = await enTenant(SABORES, () => registrador().ejecutar(pedido));

    const [fila] = await consultar<Record<string, unknown>>(
      `SELECT numero, estado, recibida_en::text, plazo_dias_habiles, vence_en::text, alerta_50_en::text, alerta_80_en::text, titular_nombre, version
         FROM aud.solicitud_arco WHERE id = $1`,
      [pedido.id],
    );
    expect(fila).toEqual({
      numero: solicitud.datos.numero,
      estado: 'REGISTRADA',
      recibida_en: '2026-10-12',
      plazo_dias_habiles: 20,
      vence_en: '2026-11-04',
      alerta_50_en: '2026-10-23',
      alerta_80_en: '2026-10-30',
      titular_nombre: 'Juana Quispe',
      version: 1,
    });
    expect(solicitud.datos.numero).toMatch(/^ARCO-2026-\d{5}$/);
    expect(await outboxDe(pedido.id)).toEqual([
      { event_type: 'arco.solicitado', tenant_id: SABORES, payload: { solicitud_id: pedido.id, numero: solicitud.datos.numero, derecho: 'ACCESO', vence_en: '2026-11-04' } },
    ]);
    const auditadas = (await entorno.filas(SABORES)).filter((filaAuditoria) => filaAuditoria.entidad_id === pedido.id);
    expect(auditadas.map((filaAuditoria) => [filaAuditoria.accion, filaAuditoria.usuario_id])).toEqual([['aud.arco.registrar', ANA]]);
    const despues = JSON.stringify(auditadas[0].despues);
    for (const dato of ['Juana', '45678912', 'juana@correo.pe', 'Quiero saber']) expect(despues).not.toContain(dato);

    const releida = await enTenant(SABORES, () => entorno.unidadDeTrabajo.run(() => repositorio().porId(pedido.id)));
    expect(releida?.datos).toMatchObject({ titular: pedido.titular, plazo: solicitud.datos.plazo, documentoArchivoId: pedido.documentoArchivoId });
  });

  it('si la auditoría falla no queda ni la solicitud ni el evento ni el número', async () => {
    const antes = await consultar<{ ultimo: number }>('SELECT ultimo FROM aud.contador_arco WHERE tenant_id = $1', [SABORES]);
    const pedido = pedidoNuevo();
    const auditoriaCaida: AuditoriaPort = { ...auditoria, registrar: async () => Promise.reject(new Error('auditoría caída')) };

    await expect(enTenant(SABORES, () => registrador(auditoriaCaida).ejecutar(pedido))).rejects.toThrow('auditoría caída');
    expect(await consultar('SELECT id FROM aud.solicitud_arco WHERE id = $1', [pedido.id])).toEqual([]);
    expect(await outboxDe(pedido.id)).toEqual([]);
    expect(await consultar('SELECT ultimo FROM aud.contador_arco WHERE tenant_id = $1', [SABORES])).toEqual(antes);
  });

  it('registros concurrentes del mismo tenant sacan números correlativos sin huecos ni repetidos', async () => {
    const antes = await consultar<{ ultimo: number }>('SELECT ultimo FROM aud.contador_arco WHERE tenant_id = $1', [SABORES]);
    const inicio = antes[0]?.ultimo ?? 0;
    const registradas = await Promise.all(Array.from({ length: REGISTROS_CONCURRENTES }, () => enTenant(SABORES, () => registrador().ejecutar(pedidoNuevo()))));

    const numeros = registradas.map((solicitud) => Number(solicitud.datos.numero.slice(-5))).sort((a, b) => a - b);
    expect(numeros).toEqual(Array.from({ length: REGISTROS_CONCURRENTES }, (_, indice) => inicio + indice + 1));
  });

  it('el mismo id dos veces devuelve la misma solicitud; otro tenant no la ve ni puede registrar ese id', async () => {
    const pedido = pedidoNuevo();
    const primera = await enTenant(SABORES, () => registrador().ejecutar(pedido));
    const repetida = await enTenant(SABORES, () => registrador().ejecutar(pedido));

    expect(repetida.datos.numero).toBe(primera.datos.numero);
    expect(await outboxDe(pedido.id)).toHaveLength(1);
    expect(await enTenant(ANDINA, () => entorno.unidadDeTrabajo.run(() => repositorio().porId(pedido.id)))).toBeNull();
    const listadoAndina = await enTenant(ANDINA, () => entorno.unidadDeTrabajo.run(() => repositorio().listar({ pagina: 1, tamano: 100 }, '2026-10-12')));
    expect(listadoAndina).toEqual({ items: [], total: 0 });
    await expect(enTenant(ANDINA, () => registrador().ejecutar(pedido))).rejects.toBeInstanceOf(SolicitudArcoDistintaError);
  });

  it('TR-CA-220: la RECTIFICACION alerta una vez por umbral aunque dos corridas se pisen; una cerrada no alerta', async () => {
    const tenant = uuidV7();
    const abierta = await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo({ derecho: 'RECTIFICACION' })));
    const cerrada = await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo({ derecho: 'RECTIFICACION' })));
    await consultar(`UPDATE aud.solicitud_arco SET estado = 'CERRADA', version = version + 1 WHERE id = $1`, [cerrada.id]);
    const avisos: unknown[] = [];
    const alertar = new AlertarPlazosArco({
      unidadDeTrabajo: entorno.unidadDeTrabajo,
      contexto: entorno.contexto,
      reloj,
      eventos,
      auditoria,
      repositorio: repositorio(),
      umbrales: new ArcoPorAlertarSql(entorno.dataSource),
      informar: () => undefined,
      avisar: (_mensaje, datos) => avisos.push(datos),
    });

    // Miércoles 21/10: día hábil 8 de 10, con el 50 % (sábado 17) sin emitir.
    ahora = enLima('2026-10-21');
    await Promise.all([alertar.ejecutar(), alertar.ejecutar()]);
    await alertar.ejecutar();

    const porVencer = (await outboxDe(abierta.id)).filter((evento) => evento.event_type === 'aud.arco.por_vencer');
    expect(porVencer.map((evento) => [evento.payload.umbral, evento.payload.dias_restantes])).toEqual([
      [50, 5],
      [80, 2],
    ]);
    expect(await consultar('SELECT umbral FROM aud.alerta_arco WHERE solicitud_id = $1 ORDER BY umbral', [abierta.id])).toEqual([{ umbral: 50 }, { umbral: 80 }]);
    expect(await consultar('SELECT umbral FROM aud.alerta_arco WHERE solicitud_id = $1', [cerrada.id])).toEqual([]);
    expect((await entorno.filas(tenant)).filter((fila) => fila.entidad_id === abierta.id).map((fila) => fila.accion)).toEqual([
      'aud.arco.registrar',
      'aud.arco.alertar',
      'aud.arco.alertar',
    ]);
  });

  it('spec 67: abiertas=true trae las abiertas de la que vence antes a la que vence después; false, las demás', async () => {
    const tenant = uuidV7();
    await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo({ derecho: 'RECTIFICACION' })));
    await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo()));
    const oposicion = await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo({ derecho: 'OPOSICION' })));
    await consultar(
      `UPDATE aud.solicitud_arco
          SET estado = 'RESPONDIDA', decision = 'PROCEDE', fundamento = 'Se dejó de usar el dato para publicidad.', respondida_en = '2026-10-13', version = version + 1
        WHERE id = $1`,
      [oposicion.id],
    );
    const derechos = (filtro: Parameters<RepositorioSolicitudesArcoTypeOrm['listar']>[0]) =>
      enTenant(tenant, () => entorno.unidadDeTrabajo.run(() => repositorio().listar(filtro, '2026-10-13'))).then((listado) =>
        listado.items.map((solicitud) => solicitud.datos.derecho),
      );

    // RECTIFICACION vence el 23/10 y ACCESO el 04/11; sin el filtro, la más reciente primero.
    expect(await derechos({ abiertas: true, pagina: 1, tamano: 20 })).toEqual(['RECTIFICACION', 'ACCESO']);
    expect(await derechos({ abiertas: false, pagina: 1, tamano: 20 })).toEqual(['OPOSICION']);
    expect(await derechos({ pagina: 1, tamano: 20 })).toEqual(['OPOSICION', 'ACCESO', 'RECTIFICACION']);
  });

  it('el listado filtra vencidas, estado y derecho con QueryBuilder', async () => {
    const tenant = uuidV7();
    const rectificacion = await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo({ derecho: 'RECTIFICACION' })));
    await enTenant(tenant, () => registrador().ejecutar(pedidoNuevo()));
    const listar = new ListarSolicitudesArco({ unidadDeTrabajo: entorno.unidadDeTrabajo, reloj, repositorio: repositorio(), calendario });
    const ids = (filtro: Parameters<ListarSolicitudesArco['ejecutar']>[0]) =>
      enTenant(tenant, () => listar.ejecutar(filtro)).then((listado) => listado.items.map(({ solicitud }) => solicitud.datos.derecho));

    ahora = enLima('2026-10-26');
    expect(await ids({ vencidas: true, pagina: 1, tamano: 20 })).toEqual(['RECTIFICACION']);
    expect(await ids({ vencidas: false, pagina: 1, tamano: 20 })).toEqual(['ACCESO']);
    expect(await ids({ derecho: 'ACCESO', pagina: 1, tamano: 20 })).toEqual(['ACCESO']);
    expect((await ids({ pagina: 1, tamano: 20 })).sort()).toEqual(['ACCESO', 'RECTIFICACION']);
    await consultar(
      `UPDATE aud.solicitud_arco
          SET estado = 'RESPONDIDA', decision = 'PROCEDE', fundamento = 'Se corrigió el dato en los sistemas.', respondida_en = '2026-10-26', version = version + 1
        WHERE id = $1`,
      [rectificacion.id],
    );
    expect(await ids({ vencidas: true, pagina: 1, tamano: 20 })).toEqual([]);
    expect(await ids({ estado: 'RESPONDIDA', pagina: 1, tamano: 20 })).toEqual(['RECTIFICACION']);
  });
});
