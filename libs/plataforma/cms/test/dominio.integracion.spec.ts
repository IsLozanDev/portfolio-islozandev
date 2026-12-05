import { ConsultarSitios } from '../src/application/consultar-sitios.js';
import { CrearSitio } from '../src/application/crear-sitio.js';
import { RegistrarDominioPropio, RetirarDominio, VerificarDominio } from '../src/application/dominios-propios.js';
import { VerificarDominiosPendientes, type ResultadoVerificacionDominios } from '../src/application/verificar-dominios-pendientes.js';
import type { VistaDominio, VistaSitio } from '../src/application/vista-sitio.js';
import { MENSAJE_PLAZO_VENCIDO, type RegistroDns } from '../src/domain/dominio.js';
import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { PLAZO_VERIFICACION_DNS_MS } from '../src/domain/plazos.js';
import { tokenDeVerificacion } from '../src/infrastructure/dominios/proveedor-dominios.simulado.js';
import { crearEntornoCms, type EntornoCms } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

const UN_MINUTO_MS = 60_000;
const HOST_DONLUCHO = 'www.polleriadonlucho.pe';

describeConDb('TR-CMS: dominio propio y verificación periódica sobre PostgreSQL 16 (spec 83)', () => {
  let entorno: EntornoCms;
  let tenantA: string;
  let tenantB: string;
  let sitioA: VistaSitio;
  let sitioB: VistaSitio;
  let dominioA: VistaDominio;

  const errorDe = async (promesa: Promise<unknown>) => promesa.then(() => null, (error: { code?: string }) => error.code);
  const registrar = (tenantId: string, sitioId: string, host: string) =>
    entorno.en(tenantId, () => new RegistrarDominioPropio(entorno.dependencias).ejecutar(sitioId, host));
  const verificarAMano = (tenantId: string, sitioId: string, dominioId: string) =>
    entorno.en(tenantId, () => new VerificarDominio(entorno.dependencias).ejecutar(sitioId, dominioId));
  const retirar = (tenantId: string, sitioId: string, dominioId: string) =>
    entorno.en(tenantId, () => new RetirarDominio(entorno.dependencias).ejecutar(sitioId, dominioId));
  const avisos: Array<Record<string, unknown>> = [];
  const correrWorker = (): Promise<ResultadoVerificacionDominios> =>
    new VerificarDominiosPendientes({ ...entorno.dependencias, avisar: (_mensaje, datos) => avisos.push(datos) }).ejecutar();
  const detalle = (tenantId: string, sitioId: string) => entorno.en(tenantId, () => new ConsultarSitios(entorno.dependencias).obtener(sitioId));
  const filaDominio = async (dominioId: string) => {
    const [fila] = await entorno.dataSource.query(
      'SELECT estado, verificacion_desde, ultima_verificacion_en, verificado_en, activado_en, ultimo_error FROM cms.dominio WHERE id = $1',
      [dominioId],
    );
    return fila;
  };
  const crearRegistrosDns = (registros: readonly RegistroDns[]) => {
    for (const registro of registros) entorno.dns.set(`${registro.tipo} ${registro.nombre}`, [registro.valor]);
  };
  const tiposDeEvento = async (tenantId: string) => (await entorno.outbox(tenantId)).map((evento) => evento.event_type);

  beforeAll(async () => {
    entorno = await crearEntornoCms();
    tenantA = await entorno.tenant('c1', { REST: 'ACTIVA' });
    tenantB = await entorno.tenant('d1', { REST: 'ACTIVA', PSI: 'ACTIVA' });
    sitioA = await entorno.en(tenantA, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo: 'REST', subdominio: 'polleria-c1' }));
    sitioB = await entorno.en(tenantB, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo: 'REST', subdominio: 'cevicheria-d1' }));
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    entorno.auditados.length = 0;
    avisos.length = 0;
  });

  describe('RegistrarDominioPropio', () => {
    it('TR-CA-290: queda PENDIENTE_DNS con el CNAME y el TXT a crear, que el detalle del sitio muestra', async () => {
      dominioA = await registrar(tenantA, sitioA.id, 'WWW.PolleriaDonLucho.pe');

      expect(dominioA).toMatchObject({ host: HOST_DONLUCHO, tipo: 'PROPIO', estado: 'PENDIENTE_DNS', ultimaVerificacionEn: null });
      expect(dominioA.registrosDns).toEqual([
        { tipo: 'CNAME', nombre: HOST_DONLUCHO, valor: 'cname.sazonpos.pe' },
        { tipo: 'TXT', nombre: `_vitrina.${HOST_DONLUCHO}`, valor: tokenDeVerificacion(dominioA.id) },
      ]);
      expect((await detalle(tenantA, sitioA.id)).dominios.map((dominio) => [dominio.tipo, dominio.estado, dominio.registrosDns.length])).toEqual([
        ['SUBDOMINIO', 'ACTIVO', 0],
        ['PROPIO', 'PENDIENTE_DNS', 2],
      ]);
      expect((await entorno.outbox(tenantA)).at(-1)).toEqual({
        event_type: EVENTOS_CMS.dominioRegistrado,
        aggregate_id: dominioA.id,
        payload: { dominio_id: dominioA.id, sitio_id: sitioA.id, producto_codigo: 'REST', host: HOST_DONLUCHO, tipo: 'PROPIO' },
      });
      expect(entorno.auditados).toEqual([expect.objectContaining({ accion: 'cms.dominio.registrar', entidadTipo: 'cms_dominio', entidadId: dominioA.id })]);
    });

    it.each([['tienda.sazonpos.pe'], ['psicoagenda.pe'], ['no es un host'], ['polleria.pe:8080']])('%s da DOMINIO_INVALIDO', async (host) => {
      expect(await errorDe(registrar(tenantB, sitioB.id, host))).toBe('DOMINIO_INVALIDO');
    });

    it('un segundo dominio propio vigente del mismo sitio da DOMINIO_PROPIO_EXISTENTE', async () => {
      expect(await errorDe(registrar(tenantA, sitioA.id, 'otro.polleria.pe'))).toBe('DOMINIO_PROPIO_EXISTENTE');
    });

    it('el host vigente en un sitio de otro tenant da DOMINIO_EN_USO y no deja rastro', async () => {
      const outboxAntes = await entorno.outbox(tenantB);
      expect(await errorDe(registrar(tenantB, sitioB.id, HOST_DONLUCHO))).toBe('DOMINIO_EN_USO');
      expect(await entorno.outbox(tenantB)).toEqual(outboxAntes);
      expect(entorno.auditados).toEqual([]);
    });

    it('el sitio de otro tenant da SITIO_NO_ENCONTRADO', async () => {
      expect(await errorDe(registrar(tenantB, sitioA.id, 'www.ajena.pe'))).toBe('SITIO_NO_ENCONTRADO');
    });
  });

  describe('VerificarDominiosPendientes (worker)', () => {
    it('TR-CA-290: sin los registros DNS sigue PENDIENTE_DNS, con ultima_verificacion_en y sin eventos nuevos', async () => {
      const eventosAntes = await tiposDeEvento(tenantA);
      const resultado = await correrWorker();

      expect(resultado).toMatchObject({ activados: 0, vencidos: 0, fallidos: 0 });
      const fila = await filaDominio(dominioA.id);
      expect(fila.estado).toBe('PENDIENTE_DNS');
      expect(fila.ultima_verificacion_en).not.toBeNull();
      expect(await tiposDeEvento(tenantA)).toEqual(eventosAntes);
    });

    it('con los registros presentes pasa a ACTIVO, publica cms.dominio.activado y el host resuelve', async () => {
      crearRegistrosDns(dominioA.registrosDns);
      expect(await entorno.dependencias.lecturaPublica.sitioPorHost(HOST_DONLUCHO)).toBeNull();

      expect(await correrWorker()).toMatchObject({ activados: 1, fallidos: 0 });

      const fila = await filaDominio(dominioA.id);
      expect(fila).toMatchObject({ estado: 'ACTIVO', ultimo_error: null });
      expect(fila.verificado_en).not.toBeNull();
      expect(fila.activado_en).not.toBeNull();
      expect((await entorno.outbox(tenantA)).at(-1)).toMatchObject({ event_type: EVENTOS_CMS.dominioActivado, aggregate_id: dominioA.id });
      expect(await entorno.dependencias.lecturaPublica.sitioPorHost(HOST_DONLUCHO)).toMatchObject({ tenantId: tenantA, sitioId: sitioA.id });
    });

    it('una segunda corrida no cambia nada (idempotente)', async () => {
      const filaAntes = await filaDominio(dominioA.id);
      const eventosAntes = await tiposDeEvento(tenantA);

      expect(await correrWorker()).toEqual({ revisados: 0, activados: 0, vencidos: 0, fallidos: 0 });
      expect(await filaDominio(dominioA.id)).toEqual(filaAntes);
      expect(await tiposDeEvento(tenantA)).toEqual(eventosAntes);
    });

    it('a las 72 h y un minuto sin registros pasa a ERROR con ultimo_error; «Verificar de nuevo» reinicia el plazo', async () => {
      const dominioB = await registrar(tenantB, sitioB.id, 'www.cevicheria-d1.pe');
      entorno.avanzarReloj(PLAZO_VERIFICACION_DNS_MS - UN_MINUTO_MS);
      expect(await correrWorker()).toMatchObject({ vencidos: 0 });
      expect((await filaDominio(dominioB.id)).estado).toBe('PENDIENTE_DNS');

      entorno.avanzarReloj(2 * UN_MINUTO_MS);
      expect(await correrWorker()).toMatchObject({ vencidos: 1 });
      expect(await filaDominio(dominioB.id)).toMatchObject({ estado: 'ERROR', ultimo_error: MENSAJE_PLAZO_VENCIDO });
      expect((await entorno.outbox(tenantB)).at(-1)).toMatchObject({ event_type: EVENTOS_CMS.dominioFallido, aggregate_id: dominioB.id });
      expect(await correrWorker()).toMatchObject({ revisados: 0 });

      const antesDeReintentar = Date.now();
      const reintentado = await verificarAMano(tenantB, sitioB.id, dominioB.id);
      expect(reintentado).toMatchObject({ estado: 'PENDIENTE_DNS', ultimoError: null });
      expect(reintentado.verificacionDesde?.getTime()).toBeGreaterThan(antesDeReintentar);
      expect(entorno.auditados.at(-1)).toMatchObject({ accion: 'cms.dominio.verificar', antes: { estado: 'ERROR' }, despues: { estado: 'PENDIENTE_DNS' } });

      crearRegistrosDns(reintentado.registrosDns);
      expect(await verificarAMano(tenantB, sitioB.id, dominioB.id)).toMatchObject({ estado: 'ACTIVO' });
    });

    it('un fallo de DNS en un dominio no frena al siguiente y se avisa sin datos personales', async () => {
      const [, cevicheria] = (await detalle(tenantB, sitioB.id)).dominios;
      await retirar(tenantB, sitioB.id, cevicheria.id);
      const caido = await registrar(tenantB, sitioB.id, 'www.caido-d1.pe');
      const listo = await registrar(tenantA, (await nuevoSitioPsi()).id, 'www.consultorio-c1.pe');
      entorno.dnsCaido.add(caido.host);
      crearRegistrosDns(listo.registrosDns);

      expect(await correrWorker()).toMatchObject({ activados: 1, fallidos: 1 });
      expect((await filaDominio(caido.id)).estado).toBe('PENDIENTE_DNS');
      expect((await filaDominio(listo.id)).estado).toBe('ACTIVO');
      expect(avisos).toEqual([{ evento: 'cms.dominio.verificacion_falla', dominio_id: caido.id, tenant_id: tenantB, error: 'Error' }]);
    });
  });

  describe('VerificarDominio y RetirarDominio', () => {
    it('«Verificar de nuevo» sobre un dominio ACTIVO da TRANSICION_DOMINIO_INVALIDA', async () => {
      expect(await errorDe(verificarAMano(tenantA, sitioA.id, dominioA.id))).toBe('TRANSICION_DOMINIO_INVALIDA');
    });

    it('el subdominio de la plataforma no se retira', async () => {
      const [subdominio] = (await detalle(tenantA, sitioA.id)).dominios;
      expect(await errorDe(retirar(tenantA, sitioA.id, subdominio.id))).toBe('TRANSICION_DOMINIO_INVALIDA');
    });

    it('un dominio de otro tenant o de otro sitio da DOMINIO_NO_ENCONTRADO', async () => {
      expect(await errorDe(retirar(tenantB, sitioB.id, dominioA.id))).toBe('DOMINIO_NO_ENCONTRADO');
      expect(await errorDe(verificarAMano(tenantA, sitioB.id, dominioA.id))).toBe('DOMINIO_NO_ENCONTRADO');
    });

    it('retirar lo deja RETIRADO, deja de resolver, publica el evento, audita y el host queda libre para otro tenant', async () => {
      const retirado = await retirar(tenantA, sitioA.id, dominioA.id);

      expect(retirado.estado).toBe('RETIRADO');
      expect(await entorno.dependencias.lecturaPublica.sitioPorHost(HOST_DONLUCHO)).toBeNull();
      expect((await entorno.outbox(tenantA)).at(-1)).toMatchObject({ event_type: EVENTOS_CMS.dominioRetirado, aggregate_id: dominioA.id });
      expect(entorno.auditados).toEqual([
        expect.objectContaining({ accion: 'cms.dominio.retirar', antes: { estado: 'ACTIVO' }, despues: { estado: 'RETIRADO' } }),
      ]);
      expect((await detalle(tenantA, sitioA.id)).dominios.map((dominio) => dominio.tipo)).toEqual(['SUBDOMINIO']);

      const [, caido] = (await detalle(tenantB, sitioB.id)).dominios;
      await retirar(tenantB, sitioB.id, caido.id);
      expect(await registrar(tenantB, sitioB.id, HOST_DONLUCHO)).toMatchObject({ host: HOST_DONLUCHO, estado: 'PENDIENTE_DNS' });
    });

    it('retirar dos veces da TRANSICION_DOMINIO_INVALIDA', async () => {
      expect(await errorDe(retirar(tenantA, sitioA.id, dominioA.id))).toBe('TRANSICION_DOMINIO_INVALIDA');
    });
  });

  async function nuevoSitioPsi(): Promise<VistaSitio> {
    await entorno.dataSource.query(
      `INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES (gen_random_uuid(), $1, 'PSI', 'BASICO', 'ACTIVA', 1)`,
      [tenantA],
    );
    return entorno.en(tenantA, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo: 'PSI', subdominio: 'consultorio-c1' }));
  }
});
