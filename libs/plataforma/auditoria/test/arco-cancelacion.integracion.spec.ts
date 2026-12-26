import { InMemoryEventSchemaValidator, OutboxPublisher, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import type { DependenciasAtencionConCorreo } from '../src/application/arco/atender-solicitud-arco.js';
import { ConsultarSolicitudArco } from '../src/application/arco/consultar-solicitud-arco.js';
import { DecidirSolicitudArco } from '../src/application/arco/decidir-solicitud-arco.js';
import { EjecutarCancelacionArco } from '../src/application/arco/ejecutar-cancelacion-arco.js';
import { IniciarAtencionArco } from '../src/application/arco/iniciar-atencion-arco.js';
import { RecolectarAportesArco } from '../src/application/arco/recolectar-aportes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import type { AuditoriaPort } from '../src/application/ports/auditoria.port.js';
import type { EjecutorCancelacion } from '../src/application/ports/cancelacion-arco.port.js';
import type { SolicitudArco } from '../src/domain/arco/solicitud-arco.js';
import { registrarEsquemasAud } from '../src/infrastructure/event-schemas.js';
import { ContadorArcoTypeOrm } from '../src/infrastructure/typeorm/contador-arco.typeorm.js';
import { PuntoDeRetornoTypeOrm } from '../src/infrastructure/typeorm/punto-de-retorno.typeorm.js';
import { RepositorioAportesArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-aportes-arco.typeorm.js';
import { RepositorioCancelacionArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-cancelacion-arco.typeorm.js';
import { RepositorioSolicitudesArcoTypeOrm } from '../src/infrastructure/typeorm/repositorio-solicitudes-arco.typeorm.js';
import { solicitudArcoDetalleDto } from '../src/interface/arco.http.js';
import { CalendarioMemoria, CorreoTitularMemoria, DocumentosMemoria, EjecutorMemoria, PlazosMemoria, TitularesMemoria } from './support/arco-memoria.js';
import { crearEntornoAuditoria, type EntornoAuditoria } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

const ANA = uuidV7();
const JUANA = uuidV7();
const FUNDAMENTO = 'Se verificó la identidad del titular y corresponde cancelar sus datos.';
const RECEPCION = new Date('2026-10-12T15:00:00Z');

interface FilaCancelacion {
  ejecutor: string;
  resultado: string;
  detalle: Record<string, number> | null;
  intentos: number;
  tenant_id: string;
}

describeConDb('Cancelación ARCO con PostgreSQL 16 (spec 68)', () => {
  let entorno: EntornoAuditoria;
  let auditoria: AuditoriaPort;
  let eventos: OutboxPublisher;
  let documentos: DocumentosMemoria;
  let titulares: TitularesMemoria;
  const reloj = { now: () => RECEPCION };
  const calendario = new CalendarioMemoria();
  const consultar = <T>(sql: string, parametros: unknown[] = []): Promise<T[]> => entorno.dataSource.query(sql, parametros);
  const enTenant = <T>(tenantId: string, trabajo: () => Promise<T>) => entorno.contexto.run({ tenantId, actorId: ANA }, trabajo);
  const cancelaciones = () => new RepositorioCancelacionArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto);
  const filasDe = (solicitudId: string) =>
    consultar<FilaCancelacion>('SELECT ejecutor, resultado, detalle, intentos, tenant_id FROM aud.cancelacion_arco WHERE solicitud_id = $1 ORDER BY ejecutor', [solicitudId]);
  const dependencias = (): DependenciasAtencionConCorreo => ({
    unidadDeTrabajo: entorno.unidadDeTrabajo,
    contexto: entorno.contexto,
    reloj,
    eventos,
    auditoria,
    repositorio: new RepositorioSolicitudesArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto),
    correo: new CorreoTitularMemoria(),
    ids: { next: uuidV7 },
  });
  const enVersion = ({ id, version }: SolicitudArco) => ({ id, version });

  /** Una CANCELACION registrada, en atención y con PROCEDE: queda EN_EJECUCION. */
  async function cancelacionProcedente(tenantId: string): Promise<SolicitudArco> {
    const id = uuidV7();
    const documentoArchivoId = uuidV7();
    documentos.disponible(documentoArchivoId, id);
    return enTenant(tenantId, async () => {
      const registrada = await new RegistrarSolicitudArco({
        ...dependencias(),
        contador: new ContadorArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto),
        documentos,
        titulares,
        plazos: new PlazosMemoria(),
        calendario,
      }).ejecutar({
        id,
        derecho: 'CANCELACION',
        descripcion: 'Quiero que borren mis datos',
        canal: 'CORREO',
        recibidaEn: '2026-10-12',
        titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
        documentoArchivoId,
      });
      const iniciada = await new IniciarAtencionArco({
        ...dependencias(),
        recolector: new RecolectarAportesArco({
          aportantes: [],
          aportes: new RepositorioAportesArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto),
          puntoDeRetorno: new PuntoDeRetornoTypeOrm(entorno.unidadDeTrabajo),
          avisar: () => undefined,
        }),
      }).ejecutar(enVersion(registrada));
      return new DecidirSolicitudArco(dependencias()).ejecutar({ ...enVersion(iniciada), decision: 'PROCEDE', fundamento: FUNDAMENTO, confirmado: true });
    });
  }

  const cancelar = (tenantId: string, solicitud: SolicitudArco, ejecutores: EjecutorCancelacion[]) =>
    enTenant(tenantId, () =>
      new EjecutarCancelacionArco({
        ...dependencias(),
        ejecutores,
        cancelaciones: cancelaciones(),
        puntoDeRetorno: new PuntoDeRetornoTypeOrm(entorno.unidadDeTrabajo),
        avisar: () => undefined,
      }).ejecutar({ ...enVersion(solicitud), confirmado: true }),
    );

  beforeAll(async () => {
    entorno = await crearEntornoAuditoria();
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasAud(validador);
    eventos = new OutboxPublisher(entorno.unidadDeTrabajo, entorno.contexto, validador, { next: uuidV7 });
    auditoria = { registrar: (entrada) => entorno.registrarEvento.ejecutar(entrada), registrarAccesoSensible: (entrada) => entorno.registrarAccesoSensible.ejecutar(entrada) };
  });

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    documentos = new DocumentosMemoria();
    titulares = new TitularesMemoria();
    titulares.personas.set('DNI:45678912', JUANA);
  });

  it('un ejecutor que rompe una consulta queda en ERROR sin abortar la transacción; el reintento solo lo corre a él y completa', async () => {
    const tenant = uuidV7();
    const per = new EjecutorMemoria('PER', { resultado: 'ANONIMIZADO', detalle: { contactos: 2 } });
    let roto = true;
    const not: EjecutorCancelacion = {
      codigo: 'NOT',
      ejecutar: async () => {
        // La consulta falla en la base: sin punto de retorno la transacción quedaría abortada.
        if (roto) await entorno.unidadDeTrabajo.manager.query('SELECT 1 / 0');
        return { resultado: 'SIN_DATOS', detalle: null };
      },
    };
    const procedente = await cancelacionProcedente(tenant);

    const intentada = await cancelar(tenant, procedente, [per, not]);

    expect(intentada.datos.atencion.ejecutadaEn).toBeNull();
    expect(await filasDe(procedente.id)).toEqual([
      { ejecutor: 'NOT', resultado: 'ERROR', detalle: null, intentos: 1, tenant_id: tenant },
      { ejecutor: 'PER', resultado: 'ANONIMIZADO', detalle: { contactos: 2 }, intentos: 1, tenant_id: tenant },
    ]);

    roto = false;
    const ejecutada = await cancelar(tenant, intentada, [per, not]);

    expect(ejecutada.datos.atencion.ejecutadaEn).toEqual(RECEPCION);
    expect((await filasDe(procedente.id)).map(({ ejecutor, resultado, intentos }) => [ejecutor, resultado, intentos])).toEqual([
      ['NOT', 'SIN_DATOS', 2],
      ['PER', 'ANONIMIZADO', 1],
    ]);
    expect(per.titulares).toHaveLength(1);
    const salientes = await consultar<{ event_type: string }>('SELECT event_type FROM sync.outbox WHERE aggregate_id = $1 ORDER BY seq', [procedente.id]);
    expect(salientes.filter(({ event_type }) => event_type === 'persona.cancelacion_aprobada')).toHaveLength(1);
  });

  it('el detalle trae la cancelación leída de aud.cancelacion_arco; la auditoría no lleva datos del titular', async () => {
    const tenant = uuidV7();
    const procedente = await cancelacionProcedente(tenant);
    await cancelar(tenant, procedente, [new EjecutorMemoria('FE', { resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes: 3 } })]);

    const detalle = await enTenant(tenant, () =>
      new ConsultarSolicitudArco({
        ...dependencias(),
        calendario,
        aportes: new RepositorioAportesArcoTypeOrm(entorno.unidadDeTrabajo, entorno.contexto),
        cancelaciones: cancelaciones(),
      }).ejecutar(procedente.id),
    );

    expect(solicitudArcoDetalleDto(detalle).cancelacion).toEqual([
      { ejecutor: 'FE', resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes: 3 }, ejecutado_en: RECEPCION.toISOString(), intentos: 1 },
    ]);
    const auditadas = (await entorno.filas(tenant)).filter((fila) => fila.accion === 'aud.arco.ejecutar_cancelacion');
    expect(auditadas).toHaveLength(1);
    for (const dato of ['Juana', '45678912', 'juana@correo.pe']) expect(JSON.stringify(auditadas[0].despues)).not.toContain(dato);
  });
});
