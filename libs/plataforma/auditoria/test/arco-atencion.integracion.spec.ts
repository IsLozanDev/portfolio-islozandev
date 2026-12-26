import { InMemoryEventSchemaValidator, OutboxPublisher, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { AlertarPlazosArco } from '../src/application/arco/alertar-plazos-arco.js';
import { AportanteAccesosSensibles } from '../src/application/arco/aportante-accesos-sensibles.js';
import { ConsultarSolicitudArco } from '../src/application/arco/consultar-solicitud-arco.js';
import type { DependenciasAtencionConCorreo } from '../src/application/arco/atender-solicitud-arco.js';
import { ConsultarCumplimientoArco } from '../src/application/arco/consultar-cumplimiento-arco.js';
import { DecidirSolicitudArco } from '../src/application/arco/decidir-solicitud-arco.js';
import { IniciarAtencionArco } from '../src/application/arco/iniciar-atencion-arco.js';
import { MarcarEjecucionArco } from '../src/application/arco/marcar-ejecucion-arco.js';
import { ProrrogarSolicitudArco } from '../src/application/arco/prorrogar-solicitud-arco.js';
import { RecolectarAportesArco } from '../src/application/arco/recolectar-aportes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import { ResponderSolicitudArco } from '../src/application/arco/responder-solicitud-arco.js';
import type { AportanteArco } from '../src/application/ports/aportes-arco.port.js';
import type { AuditoriaPort } from '../src/application/ports/auditoria.port.js';
import type { DecisionArco } from '../src/domain/arco/decision-arco.js';
import { ConflictoVersionArcoError, SolicitudArcoNoEncontradaError } from '../src/domain/arco/errores-arco.js';
import type { PedidoArco, SolicitudArco } from '../src/domain/arco/solicitud-arco.js';
import { registrarEsquemasAud } from '../src/infrastructure/event-schemas.js';
import { solicitudArcoDetalleDto } from '../src/interface/arco.http.js';
import { ArcoPorAlertarSql } from '../src/infrastructure/typeorm/arco-por-alertar.sql.js';
import { ContadorArcoTypeOrm } from '../src/infrastructure/typeorm/contador-arco.typeorm.js';
import { LecturaAuditoriaTypeOrm } from '../src/infrastructure/typeorm/lectura-auditoria.typeorm.js';
import { PuntoDeRetornoTypeOrm } from '../src/infrastructure/typeorm/punto-de-retorno.typeorm.js';
import { RepositorioAportesArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-aportes-arco.typeorm.js';
import { RepositorioCancelacionArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-cancelacion-arco.typeorm.js';
import { RepositorioSolicitudesArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-solicitudes-arco.typeorm.js';
import { AportanteMemoria, CalendarioMemoria, CorreoTitularMemoria, DocumentosMemoria, PlazosMemoria, TitularesMemoria } from './support/arco-memoria.js';
import { crearEntornoAuditoria, type EntornoAuditoria } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

const SABORES = uuidV7();
const ANDINA = uuidV7();
const ANA = uuidV7();
const JUANA = uuidV7();
const FUNDAMENTO = 'Se verificó la identidad del titular y corresponde atender su pedido.';
const JUSTIFICACION = 'El producto de ventas todavía no entrega sus datos y hay que esperarlo.';
const DATOS_PER = { nombres: 'Juana', contactos: [{ tipo: 'CORREO', valor: 'juana@correo.pe' }] };
// Lunes 12/10/2026 a las 10:00 de Lima.
const RECEPCION = new Date('2026-10-12T15:00:00Z');
/** Un instante a las 08:00 de Lima del día dado. */
const enLima = (fecha: string) => new Date(`${fecha}T13:00:00Z`);
// Con sábado hábil, el día hábil 8 de 20 de un ACCESO recibido el lunes 12/10.
const DIA_HABIL_8 = '2026-10-21';

interface FilaOutbox {
  event_type: string;
  payload: Record<string, unknown>;
}

describeConDb('Atención de solicitudes ARCO con PostgreSQL 16 (spec 65)', () => {
  let entorno: EntornoAuditoria;
  let auditoria: AuditoriaPort;
  let eventos: OutboxPublisher;
  let documentos: DocumentosMemoria;
  let titulares: TitularesMemoria;
  let correo: CorreoTitularMemoria;
  let compilados: Map<string, Uint8Array>;
  let aportantes: AportanteArco[];
  let ahora: Date;
  const reloj = { now: () => ahora };
  const calendario = new CalendarioMemoria();
  const consultar = <T>(sql: string, parametros: unknown[] = []): Promise<T[]> => entorno.dataSource.query(sql, parametros);
  const repositorio = () => new RepositorioSolicitudesArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto);
  const aportes = () => new RepositorioAportesArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto);
  const enTenant = <T>(tenantId: string, trabajo: () => Promise<T>) => entorno.contexto.run({ tenantId, actorId: ANA }, trabajo);
  const outboxDe = (solicitudId: string) => consultar<FilaOutbox>('SELECT event_type, payload FROM sync.outbox WHERE aggregate_id = $1 ORDER BY seq', [solicitudId]);
  const aportesDe = (solicitudId: string) =>
    consultar<{ aportante: string; estado: string; intentos: number; tenant_id: string }>(
      'SELECT aportante, estado, intentos, tenant_id FROM aud.aporte_arco WHERE solicitud_id = $1 ORDER BY aportante',
      [solicitudId],
    );
  const accionesDe = async (tenantId: string, solicitudId: string) => (await entorno.filas(tenantId)).filter((fila) => fila.entidad_id === solicitudId).map((fila) => fila.accion);

  const dependencias = (): DependenciasAtencionConCorreo => ({
    unidadDeTrabajo: entorno.unidadDeTrabajo,
    contexto: entorno.contexto,
    reloj,
    eventos,
    auditoria,
    repositorio: repositorio(),
    correo,
    ids: { next: uuidV7 },
  });
  const almacen = {
    guardar: async ({ contenido }: { contenido: Uint8Array }) => {
      const archivoId = uuidV7();
      compilados.set(archivoId, contenido);
      return archivoId;
    },
  };
  const enVersion = ({ id, version }: SolicitudArco) => ({ id, version });

  const registrar = (tenantId: string, cambios: Partial<PedidoArco> = {}) => {
    const id = uuidV7();
    const documentoArchivoId = uuidV7();
    documentos.disponible(documentoArchivoId, id);
    return enTenant(tenantId, () =>
      new RegistrarSolicitudArco({
        ...dependencias(),
        contador: new ContadorArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto),
        documentos,
        titulares,
        plazos: new PlazosMemoria(),
        calendario,
      }).ejecutar({
        id,
        derecho: 'ACCESO',
        descripcion: 'Quiero saber qué datos míos guardan',
        canal: 'CORREO',
        recibidaEn: '2026-10-12',
        titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
        documentoArchivoId,
        ...cambios,
      }),
    );
  };
  const iniciar = (tenantId: string, solicitud: SolicitudArco) =>
    enTenant(tenantId, () =>
      new IniciarAtencionArco({
        ...dependencias(),
        recolector: new RecolectarAportesArco({
          aportantes,
          aportes: aportes(),
          puntoDeRetorno: new PuntoDeRetornoTypeOrm(entorno.unidadDeTrabajo),
          avisar: () => undefined,
        }),
      }).ejecutar(enVersion(solicitud)),
    );
  const decidir = (tenantId: string, solicitud: SolicitudArco, decision: DecisionArco = 'PROCEDE') =>
    enTenant(tenantId, () => new DecidirSolicitudArco(dependencias()).ejecutar({ ...enVersion(solicitud), decision, fundamento: FUNDAMENTO, confirmado: true }));
  const responder = (tenantId: string, solicitud: SolicitudArco) =>
    enTenant(tenantId, () => new ResponderSolicitudArco({ ...dependencias(), aportes: aportes(), almacen, cancelaciones: new RepositorioCancelacionArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto) }).ejecutar(enVersion(solicitud)));
  // Con el reloj del sistema: el registro de auditoría del entorno fecha los accesos con SystemClock.
  const aportanteAud = () => new AportanteAccesosSensibles(new LecturaAuditoriaTypeOrm(entorno.unidadDeTrabajo, entorno.contexto), { now: () => new Date() });

  beforeAll(async () => {
    entorno = await crearEntornoAuditoria();
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasAud(validador);
    eventos = new OutboxPublisher(entorno.unidadDeTrabajo, entorno.contexto, validador, { next: uuidV7 });
    auditoria = { registrar: (entrada) => entorno.registrarEvento.ejecutar(entrada), registrarAccesoSensible: (entrada) => entorno.registrarAccesoSensible.ejecutar(entrada) };
  });

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    ahora = RECEPCION;
    documentos = new DocumentosMemoria();
    titulares = new TitularesMemoria();
    titulares.personas.set('DNI:45678912', JUANA);
    correo = new CorreoTitularMemoria();
    compilados = new Map();
    aportantes = [new AportanteMemoria('PER', { estado: 'APORTADO', datos: DATOS_PER }), aportanteAud()];
  });

  it('TR-CA-219: ACCESO respondido con PROCEDE en su día hábil 8 queda RESPONDIDA en plazo, con aportes de PER y AUD y el compilado adjunto', async () => {
    const tenant = uuidV7();
    const recurso = uuidV7();
    await enTenant(tenant, () =>
      entorno.unidadDeTrabajo.run(() => auditoria.registrarAccesoSensible({ recursoTipo: 'EXPEDIENTE', recursoId: recurso, personaTitularId: JUANA, finalidad: 'ATENCION' })),
    );
    const registrada = await registrar(tenant);
    ahora = enLima(DIA_HABIL_8);
    const iniciada = await iniciar(tenant, registrada);
    const decidida = await decidir(tenant, iniciada);
    const respondida = await responder(tenant, decidida);

    const compiladoArchivoId = respondida.datos.atencion.compiladoArchivoId ?? '';
    const [fila] = await consultar<Record<string, unknown>>(
      `SELECT estado, decision, fundamento, decidida_por, respondida_en::text, vence_en::text, compilado_archivo_id, prorrogada, version
         FROM aud.solicitud_arco WHERE id = $1`,
      [registrada.id],
    );
    expect(fila).toEqual({
      estado: 'RESPONDIDA',
      decision: 'PROCEDE',
      fundamento: FUNDAMENTO,
      decidida_por: ANA,
      respondida_en: DIA_HABIL_8,
      vence_en: '2026-11-04',
      compilado_archivo_id: compiladoArchivoId,
      prorrogada: false,
      version: respondida.version,
    });
    expect(await aportesDe(registrada.id)).toEqual([
      { aportante: 'AUD', estado: 'APORTADO', intentos: 1, tenant_id: tenant },
      { aportante: 'PER', estado: 'APORTADO', intentos: 1, tenant_id: tenant },
    ]);

    const compilado = JSON.parse(new TextDecoder().decode(compilados.get(compiladoArchivoId)));
    expect(compilado).toMatchObject({ numero: registrada.datos.numero, derecho: 'ACCESO', decision: 'PROCEDE' });
    expect(compilado.secciones).toMatchObject([
      { aportante: 'AUD', estado: 'APORTADO', datos: { accesos: [{ recurso_tipo: 'EXPEDIENTE', recurso_id: recurso, finalidad: 'ATENCION' }], truncado: false } },
      { aportante: 'PER', estado: 'APORTADO', datos: DATOS_PER },
    ]);
    expect([...correo.enviados.values()]).toMatchObject([
      { plantilla: 'ARCO_RESPUESTA', correo: 'juana@correo.pe', adjuntos: [{ archivoId: compiladoArchivoId, nombre: `${registrada.datos.numero}.json`, mime: 'application/json' }] },
    ]);
    expect(await outboxDe(registrada.id)).toEqual([
      { event_type: 'arco.solicitado', payload: { solicitud_id: registrada.id, numero: registrada.datos.numero, derecho: 'ACCESO', vence_en: '2026-11-04' } },
      { event_type: 'arco.respondida', payload: { solicitud_id: registrada.id, numero: registrada.datos.numero, derecho: 'ACCESO', decision: 'PROCEDE', en_plazo: true } },
    ]);
    const auditadas = (await entorno.filas(tenant)).filter((filaAuditoria) => filaAuditoria.entidad_id === registrada.id);
    expect(auditadas.map((filaAuditoria) => filaAuditoria.accion)).toEqual(['aud.arco.registrar', 'aud.arco.iniciar_atencion', 'aud.arco.decidir', 'aud.arco.responder']);
    const guardado = JSON.stringify(auditadas.map((filaAuditoria) => filaAuditoria.despues));
    for (const dato of ['Juana', '45678912', 'juana@correo.pe', 'Se verificó']) expect(guardado).not.toContain(dato);

    const releida = await enTenant(tenant, () => entorno.unidadDeTrabajo.run(() => repositorio().porId(registrada.id)));
    expect(releida?.datos.atencion).toEqual(respondida.datos.atencion);
  });

  it('el detalle trae los datos de cada aporte leídos de aud.aporte_arco; sin datos, null', async () => {
    const tenant = uuidV7();
    aportantes = [new AportanteMemoria('PER', { estado: 'APORTADO', datos: DATOS_PER }), new AportanteMemoria('AUD', { estado: 'SIN_DATOS' })];
    const iniciada = await iniciar(tenant, await registrar(tenant));

    const detalle = await enTenant(tenant, () => new ConsultarSolicitudArco({ ...dependencias(), calendario, aportes: aportes(), cancelaciones: new RepositorioCancelacionArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto) }).ejecutar(iniciada.id));

    expect(solicitudArcoDetalleDto(detalle).aportes.map(({ aportante, datos }) => ({ aportante, datos }))).toEqual([
      { aportante: 'AUD', datos: null },
      { aportante: 'PER', datos: DATOS_PER },
    ]);
  });

  it('un aportante que rompe una consulta queda en ERROR sin abortar la transacción; el reintento solo lo consulta a él', async () => {
    const per = new AportanteMemoria('PER', { estado: 'APORTADO', datos: DATOS_PER });
    let roto = true;
    const ventas: AportanteArco = {
      codigo: 'VENTAS',
      aportar: async () => {
        // La consulta falla en la base: sin punto de retorno la transacción quedaría abortada.
        if (roto) await entorno.unidadDeTrabajo.manager.query('SELECT 1 / 0');
        return { estado: 'SIN_DATOS' };
      },
    };
    aportantes = [per, ventas];
    const registrada = await registrar(SABORES);
    const iniciada = await iniciar(SABORES, registrada);

    expect(iniciada.datos.estado).toBe('EN_ATENCION');
    expect((await aportesDe(registrada.id)).map(({ aportante, estado, intentos }) => [aportante, estado, intentos])).toEqual([
      ['PER', 'APORTADO', 1],
      ['VENTAS', 'ERROR', 1],
    ]);

    roto = false;
    await iniciar(SABORES, iniciada);
    expect((await aportesDe(registrada.id)).map(({ aportante, estado, intentos }) => [aportante, estado, intentos])).toEqual([
      ['PER', 'APORTADO', 1],
      ['VENTAS', 'SIN_DATOS', 2],
    ]);
    expect(per.consultas).toHaveLength(1);
    expect(await accionesDe(SABORES, registrada.id)).toEqual(['aud.arco.registrar', 'aud.arco.iniciar_atencion', 'aud.arco.iniciar_atencion']);
  });

  it('sin persona enlazada PER y AUD quedan SIN_DATOS; IMPROCEDENTE cierra con su evento y el correo del fundamento', async () => {
    titulares.personas.clear();
    aportantes = [new AportanteMemoria('PER', { estado: 'SIN_DATOS' }), aportanteAud()];
    const iniciada = await iniciar(SABORES, await registrar(SABORES));
    const cerrada = await decidir(SABORES, iniciada, 'IMPROCEDENTE');

    expect((await aportesDe(iniciada.id)).map(({ aportante, estado }) => [aportante, estado])).toEqual([
      ['AUD', 'SIN_DATOS'],
      ['PER', 'SIN_DATOS'],
    ]);
    expect(await consultar('SELECT estado, decision, respondida_en::text FROM aud.solicitud_arco WHERE id = $1', [iniciada.id])).toEqual([
      { estado: 'IMPROCEDENTE', decision: 'IMPROCEDENTE', respondida_en: '2026-10-12' },
    ]);
    expect((await outboxDe(iniciada.id)).map((evento) => evento.event_type)).toEqual(['arco.solicitado', 'arco.respondida']);
    expect([...correo.enviados.values()]).toMatchObject([{ plantilla: 'ARCO_IMPROCEDENTE', variables: { fundamento: FUNDAMENTO } }]);
    expect(cerrada.datos.atencion.compiladoArchivoId).toBeNull();
  });

  it('RECTIFICACION aprobada escribe arco.rectificacion_aprobada, pasa por la ejecución y se responde sin compilado', async () => {
    aportantes = [];
    const iniciada = await iniciar(SABORES, await registrar(SABORES, { derecho: 'RECTIFICACION' }));
    const decidida = await decidir(SABORES, iniciada);
    const ejecutada = await enTenant(SABORES, () => new MarcarEjecucionArco(dependencias()).ejecutar(enVersion(decidida)));
    await responder(SABORES, ejecutada);

    expect(await outboxDe(iniciada.id)).toMatchObject([
      { event_type: 'arco.solicitado' },
      { event_type: 'arco.rectificacion_aprobada', payload: { solicitud_id: iniciada.id, numero: iniciada.datos.numero, persona_titular_id: JUANA } },
      { event_type: 'arco.respondida', payload: { decision: 'PROCEDE', en_plazo: true } },
    ]);
    expect(await consultar('SELECT estado, ejecutada_en IS NOT NULL AS ejecutada, compilado_archivo_id FROM aud.solicitud_arco WHERE id = $1', [iniciada.id])).toEqual([
      { estado: 'RESPONDIDA', ejecutada: true, compilado_archivo_id: null },
    ]);
    expect(compilados.size).toBe(0);
  });

  it('la prórroga mueve el plazo, borra las marcas de alerta y las alertas vuelven a salir sobre el tramo nuevo', async () => {
    const tenant = uuidV7();
    const registrada = await registrar(tenant);
    const alertar = new AlertarPlazosArco({
      ...dependencias(),
      umbrales: new ArcoPorAlertarSql(entorno.dataSource),
      informar: () => undefined,
      avisar: () => undefined,
    });
    const marcas = () => consultar<{ umbral: number }>('SELECT umbral FROM aud.alerta_arco WHERE solicitud_id = $1 ORDER BY umbral', [registrada.id]);

    ahora = enLima('2026-10-30');
    await alertar.ejecutar();
    expect(await marcas()).toEqual([{ umbral: 50 }, { umbral: 80 }]);
    const alertada = await enTenant(tenant, () => entorno.unidadDeTrabajo.run(() => repositorio().porId(registrada.id)));
    if (!alertada) throw new Error('sin solicitud');
    await enTenant(tenant, () => new ProrrogarSolicitudArco({ ...dependencias(), calendario }).ejecutar({ ...enVersion(alertada), justificacion: JUSTIFICACION }));

    expect(await marcas()).toEqual([]);
    expect(
      await consultar(
        'SELECT vence_en::text, alerta_50_en::text, alerta_80_en::text, vence_original_en::text, prorrogada, prorroga_justificacion FROM aud.solicitud_arco WHERE id = $1',
        [registrada.id],
      ),
    ).toEqual([
      { vence_en: '2026-11-27', alerta_50_en: '2026-11-16', alerta_80_en: '2026-11-23', vence_original_en: '2026-11-04', prorrogada: true, prorroga_justificacion: JUSTIFICACION },
    ]);
    await alertar.ejecutar();
    expect(await marcas()).toEqual([]);
    ahora = enLima('2026-11-23');
    await alertar.ejecutar();
    await alertar.ejecutar();
    expect(await marcas()).toEqual([{ umbral: 50 }, { umbral: 80 }]);
    expect((await outboxDe(registrada.id)).filter((evento) => evento.event_type === 'aud.arco.por_vencer')).toHaveLength(4);
    expect([...correo.enviados.values()]).toMatchObject([{ plantilla: 'ARCO_PRORROGA', variables: { vence_original_en: '04/11/2026', vence_en: '27/11/2026' } }]);
  });

  it('dos respuestas concurrentes sobre la misma versión: una gana y la otra responde 409, con un solo evento y un solo correo', async () => {
    aportantes = [];
    const decidida = await decidir(SABORES, await iniciar(SABORES, await registrar(SABORES)));
    const resultados = await Promise.allSettled([responder(SABORES, decidida), responder(SABORES, decidida)]);

    expect(resultados.map((resultado) => resultado.status).sort()).toEqual(['fulfilled', 'rejected']);
    const rechazada = resultados.find((resultado) => resultado.status === 'rejected');
    expect(rechazada?.status === 'rejected' && rechazada.reason).toBeInstanceOf(ConflictoVersionArcoError);
    expect((await outboxDe(decidida.id)).filter((evento) => evento.event_type === 'arco.respondida')).toHaveLength(1);
    expect(correo.enviados.size).toBe(1);
  });

  it('otro tenant no ve ni atiende la solicitud ni sus aportes', async () => {
    const iniciada = await iniciar(SABORES, await registrar(SABORES));

    expect(await enTenant(ANDINA, () => entorno.unidadDeTrabajo.run(() => aportes().deSolicitud(iniciada.id)))).toEqual([]);
    await expect(decidir(ANDINA, iniciada)).rejects.toBeInstanceOf(SolicitudArcoNoEncontradaError);
    await expect(iniciar(ANDINA, iniciada)).rejects.toBeInstanceOf(SolicitudArcoNoEncontradaError);
    expect((await aportesDe(iniciada.id)).every((aporte) => aporte.tenant_id === SABORES)).toBe(true);
    expect(await consultar('SELECT estado, decision FROM aud.solicitud_arco WHERE id = $1', [iniciada.id])).toEqual([{ estado: 'EN_ATENCION', decision: null }]);
  });

  it('TR-RNF-116: el cumplimiento cuenta por mes de recepción en plazo, fuera de plazo y en curso, solo del tenant', async () => {
    const tenant = uuidV7();
    aportantes = [];
    const enPlazo = await registrar(tenant);
    await registrar(tenant);
    const tardia = await registrar(tenant, { derecho: 'RECTIFICACION' });
    await registrar(ANDINA);
    await decidir(tenant, await iniciar(tenant, enPlazo), 'IMPROCEDENTE');
    // La RECTIFICACION vencía el 23/10: se cierra tarde. El otro ACCESO sigue abierto y vence el 04/11.
    ahora = enLima('2026-10-26');
    await decidir(tenant, await iniciar(tenant, tardia), 'IMPROCEDENTE');
    const cumplimiento = (anio: number) => enTenant(tenant, () => new ConsultarCumplimientoArco(dependencias()).ejecutar(anio));

    expect((await cumplimiento(2026))[9]).toEqual({ mes: 10, total: 3, enPlazo: 1, fueraDePlazo: 1, enCurso: 1, porcentajeEnPlazo: 50 });
    ahora = enLima('2026-11-05');
    expect((await cumplimiento(2026))[9]).toEqual({ mes: 10, total: 3, enPlazo: 1, fueraDePlazo: 2, enCurso: 0, porcentajeEnPlazo: 33.33 });
    expect((await cumplimiento(2025)).every((mes) => mes.total === 0)).toBe(true);
  });
});
