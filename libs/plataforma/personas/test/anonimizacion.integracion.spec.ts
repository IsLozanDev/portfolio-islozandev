import { AlsTenantContext, InMemoryEventSchemaValidator, OutboxPublisher, SystemClock, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { AnonimizarPersona } from '../src/application/anonimizar-persona.js';
import { RegistrarConsentimientos } from '../src/application/consentimientos/registrar-consentimientos.js';
import type { DependenciasPersonas } from '../src/application/dependencias-personas.js';
import type { PersonaDetalle, RegistrarPersonaComando } from '../src/application/ports/persona.port.js';
import { RegistrarPersona } from '../src/application/registrar-persona.js';
import { TextoFinalidad } from '../src/domain/texto-finalidad.js';
import { registrarEsquemasPer } from '../src/infrastructure/event-schemas.js';
import { RepositorioConsentimientosTypeOrm } from '../src/infrastructure/typeorm/consentimientos.repositorio.js';
import { ConsultaDuplicadosTypeOrm } from '../src/infrastructure/typeorm/consulta-duplicados.typeorm.js';
import { ConsultaPersonasTypeOrm } from '../src/infrastructure/typeorm/consulta-personas.typeorm.js';
import { ENTIDADES_PER } from '../src/infrastructure/typeorm/entidades.js';
import { RepositorioFusionesTypeOrm } from '../src/infrastructure/typeorm/fusiones.repositorio.js';
import { RepositorioPersonasTypeOrm } from '../src/infrastructure/typeorm/personas.repositorio.js';
import { ArchivosFijos, AuditoriaEspia, CatalogoFijo, IdentidadEspia, SuscripcionesFijas } from './support/dobles.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const JUANA_DNI: RegistrarPersonaComando = {
  tipoPersona: 'NATURAL',
  tipoDocumento: 'DNI',
  numeroDocumento: '45781236',
  nombres: 'Juana',
  apellidoPaterno: 'Quispe',
  apellidoMaterno: 'Mamani',
  celular: '987654321',
  correo: 'juana@correo.pe',
};
const JUANA_PASAPORTE: RegistrarPersonaComando = { ...JUANA_DNI, tipoDocumento: 'PASAPORTE', numeroDocumento: 'P1234567', apellidoMaterno: null, correo: null };
const EMPRESA: RegistrarPersonaComando = { tipoPersona: 'JURIDICA', tipoDocumento: 'RUC', numeroDocumento: '20100070970', razonSocial: 'Supermercados Peruanos S.A.', celular: '987654322' };
const TEXTO_LEGAL = 'Acepto recibir promociones por WhatsApp y correo electrónico.';
const VERSION_TEXTO = '2026-03';
const PUNTAJE_MINIMO = 60;
const PAGINA_UNICA = { pagina: 1, tamano: 50 };

interface FilaPersona {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  numero_documento: string;
  activo: boolean;
  anonimizada_en: Date | null;
}

describeConDb('Anonimización ARCO de personas con TypeORM (spec 68, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let dependencias: DependenciasPersonas;
  let auditoria: AuditoriaEspia;

  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: uuidV7() }, trabajo);

  const consultar = <Fila>(tenantId: string, sql: string, parametros: unknown[]): Promise<Fila[]> =>
    contexto.run({ tenantId }, () => unidadDeTrabajo.run(() => unidadDeTrabajo.manager.query(sql, parametros)));

  /** Juana con DNI y PROMOCIONES aceptada, y la misma Juana con pasaporte: un par de duplicados. */
  async function juanaDuplicada(tenantId: string): Promise<[PersonaDetalle, PersonaDetalle]> {
    return enTenant(tenantId, async () => {
      await unidadDeTrabajo.run(() =>
        dependencias.consentimientos.publicarTexto(
          TextoFinalidad.publicar({ id: uuidV7(), finalidad: 'PROMOCIONES', version: VERSION_TEXTO, texto: TEXTO_LEGAL, publicadoPor: uuidV7(), publicadoEn: new Date() }),
        ),
      );
      const registrar = new RegistrarPersona(dependencias);
      const conDni = await registrar.ejecutar(JUANA_DNI);
      const conPasaporte = await registrar.ejecutar(JUANA_PASAPORTE);
      await new RegistrarConsentimientos(dependencias).ejecutar({
        personaId: conDni.id,
        canal: 'WEB',
        decisiones: [{ finalidad: 'PROMOCIONES', decision: 'ACEPTA', versionTexto: VERSION_TEXTO, accionExpresa: true }],
      });
      return [conDni, conPasaporte];
    });
  }

  const leer = <Resultado>(tenantId: string, lectura: () => Promise<Resultado>): Promise<Resultado> =>
    enTenant(tenantId, () => unidadDeTrabajo.run(lectura));

  const paresDe = (tenantId: string, personaId: string) =>
    leer(tenantId, () => dependencias.consultaDuplicados.buscar({ ...PAGINA_UNICA, puntajeMinimo: PUNTAJE_MINIMO, personaId }));

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_PER });
    await dataSource.initialize();
    contexto = new AlsTenantContext();
    unidadDeTrabajo = new TypeOrmUnitOfWork(dataSource, contexto);
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasPer(validador);
    auditoria = new AuditoriaEspia();
    dependencias = {
      unidadDeTrabajo,
      contexto,
      reloj: new SystemClock(),
      ids: { next: uuidV7 },
      publicador: new OutboxPublisher(unidadDeTrabajo, contexto, validador, { next: uuidV7 }),
      personas: new RepositorioPersonasTypeOrm(unidadDeTrabajo, contexto),
      consultaPersonas: new ConsultaPersonasTypeOrm(unidadDeTrabajo, contexto),
      suscripciones: new SuscripcionesFijas(['CLI']),
      catalogo: new CatalogoFijo(),
      identidad: new IdentidadEspia(),
      consentimientos: new RepositorioConsentimientosTypeOrm(unidadDeTrabajo, contexto),
      auditoria,
      archivos: new ArchivosFijos(),
      consultaDuplicados: new ConsultaDuplicadosTypeOrm(unidadDeTrabajo, contexto),
      fusiones: new RepositorioFusionesTypeOrm(unidadDeTrabajo, contexto),
    };
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('TR-CA-221: reemplaza los datos en la base, revoca con ARCO y publica consentimiento.revocado@2', async () => {
    const tenant = uuidV7();
    const [juana] = await juanaDuplicada(tenant);
    auditoria.entradas.length = 0;

    const resultado = await enTenant(tenant, () => new AnonimizarPersona(dependencias).ejecutar(juana.id));

    expect(resultado).toEqual({ anonimizada: true, personas: 1, contactos: 2, direcciones: 0, consentimientosRevocados: 1 });
    const [fila] = await consultar<FilaPersona>(
      tenant,
      `SELECT nombres, apellido_paterno, apellido_materno, numero_documento, activo, anonimizada_en FROM per.persona WHERE id = $1`,
      [juana.id],
    );
    expect(fila).toMatchObject({ nombres: 'ANONIMIZADO', apellido_paterno: 'ANONIMIZADO', apellido_materno: null, activo: false });
    expect(fila.numero_documento).toMatch(/^X[0-9a-f]{11}$/);
    expect(fila.anonimizada_en).toBeInstanceOf(Date);
    const contactos = await consultar<{ valor: string }>(tenant, `SELECT valor FROM per.contacto WHERE persona_id = $1 ORDER BY valor`, [juana.id]);
    expect(contactos.map(({ valor }) => valor)).toEqual(['anonimizado-1', 'anonimizado-1']);
    const [revocacion] = await consultar<{ canal_revocacion: string }>(tenant, `SELECT canal_revocacion FROM per.consentimiento WHERE persona_id = $1`, [juana.id]);
    expect(revocacion).toEqual({ canal_revocacion: 'ARCO' });
    const eventos = await consultar<{ event_type: string; schema_version: number; payload: { canal: string } }>(
      tenant,
      `SELECT event_type, schema_version, payload FROM sync.outbox WHERE aggregate_id = $1 AND event_type = 'consentimiento.revocado'`,
      [juana.id],
    );
    expect(eventos).toEqual([expect.objectContaining({ schema_version: 2, payload: expect.objectContaining({ canal: 'ARCO' }) })]);
    expect(JSON.stringify(auditoria.entradas)).not.toMatch(/Juana|Quispe|45781236|987654321|juana@/);
  });

  it('una anonimizada no sale por su documento, ni en la lista, ni como candidata a duplicado; el DNI queda libre', async () => {
    const tenant = uuidV7();
    const [juana, conPasaporte] = await juanaDuplicada(tenant);
    expect((await paresDe(tenant, conPasaporte.id)).total).toBe(1);

    await enTenant(tenant, () => new AnonimizarPersona(dependencias).ejecutar(juana.id));

    expect(await leer(tenant, () => dependencias.personas.buscarPorDocumento('DNI', JUANA_DNI.numeroDocumento))).toBeNull();
    const lista = await leer(tenant, () => dependencias.consultaPersonas.buscar({ ...PAGINA_UNICA, consulta: null }));
    expect(lista.items.map(({ id }) => id)).toEqual([conPasaporte.id]);
    expect(await paresDe(tenant, conPasaporte.id)).toEqual({ items: [], total: 0 });
    const nueva = await enTenant(tenant, () => new RegistrarPersona(dependencias).ejecutar(JUANA_DNI));
    expect(nueva.id).not.toBe(juana.id);
  });

  it('una persona jurídica queda intacta', async () => {
    const tenant = uuidV7();
    const empresa = await enTenant(tenant, () => new RegistrarPersona(dependencias).ejecutar(EMPRESA));

    const resultado = await enTenant(tenant, () => new AnonimizarPersona(dependencias).ejecutar(empresa.id));

    expect(resultado.anonimizada).toBe(false);
    const [fila] = await consultar<{ razon_social: string; anonimizada_en: Date | null }>(
      tenant,
      `SELECT razon_social, anonimizada_en FROM per.persona WHERE id = $1`,
      [empresa.id],
    );
    expect(fila).toEqual({ razon_social: EMPRESA.razonSocial, anonimizada_en: null });
  });
});
