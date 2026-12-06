import { CambiarMarca } from '../src/application/cambiar-marca.js';
import { CrearSitio } from '../src/application/crear-sitio.js';
import { RegistrarDominioPropio, RetirarDominio } from '../src/application/dominios-propios.js';
import { ResolverSitioPorHost } from '../src/application/resolver-sitio-por-host.js';
import type { VistaSitio } from '../src/application/vista-sitio.js';
import { VIGENCIA_URL_MARCA_SEGUNDOS } from '../src/application/ports/archivos-marca.js';
import { crearEntornoCms, type EntornoCms } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

const LOGO = '83000000-0000-7000-8000-00000000b001';
const MILISEGUNDOS_POR_SEGUNDO = 1000;
const HOLGURA_MS = 5_000;

describeConDb('TR-CMS: resolución pública por host sobre PostgreSQL 16 (spec 83)', () => {
  let entorno: EntornoCms;
  let tenantA: string;
  let tenantB: string;
  let sitioA: VistaSitio;
  let sitioB: VistaSitio;

  const resolver = (host: string) => new ResolverSitioPorHost(entorno.dependencias).ejecutar(host);
  const errorDe = async (promesa: Promise<unknown>) => promesa.then(() => null, (error: { code?: string }) => error.code);
  const crear = (tenantId: string, subdominio: string) =>
    entorno.en(tenantId, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo: 'REST', subdominio }));

  beforeAll(async () => {
    entorno = await crearEntornoCms();
    tenantA = await entorno.tenant('e1', { REST: 'ACTIVA' });
    tenantB = await entorno.tenant('f1', { REST: 'ACTIVA' });
    sitioA = await crear(tenantA, 'anticucheria-e1');
    sitioB = await crear(tenantB, 'chifa-f1');
    entorno.archivos.set(LOGO, { tenantId: tenantA, categoria: 'CMS_LOGO', entidadTipo: 'CMS_SITIO', entidadId: sitioA.id, estado: 'DISPONIBLE' });
    await entorno.en(tenantA, () =>
      new CambiarMarca(entorno.dependencias).ejecutar(sitioA.id, {
        logoArchivoId: LOGO,
        faviconArchivoId: null,
        colorPrimario: '#c0392b',
        colorSecundario: '#2c3e50',
        tipografia: 'Lato',
        version: sitioA.version,
      }),
    );
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  it('el host activo de cada tenant devuelve su propio sitio, sin tenant_id', async () => {
    const resueltoA = await resolver('anticucheria-e1.sazonpos.pe');
    const resueltoB = await resolver('chifa-f1.sazonpos.pe');

    expect(resueltoA).toMatchObject({ sitioId: sitioA.id, productoCodigo: 'REST', host: 'anticucheria-e1.sazonpos.pe', idioma: 'es-PE' });
    expect(resueltoB).toMatchObject({ sitioId: sitioB.id, host: 'chifa-f1.sazonpos.pe' });
    expect(JSON.stringify([resueltoA, resueltoB])).not.toMatch(/tenant/i);
  });

  it('la marca trae colores, tipografía y URLs firmadas en el tenant del sitio, que vencen a los 300 s', async () => {
    const antes = Date.now();
    const { marca } = await resolver('anticucheria-e1.sazonpos.pe');

    expect(marca).toEqual({
      colorPrimario: '#c0392b',
      colorSecundario: '#2c3e50',
      tipografia: 'Lato',
      logoUrl: `https://almacen.test/${LOGO}`,
      faviconUrl: null,
      urlsExpiranEn: expect.any(Date),
    });
    const vigenciaMs = VIGENCIA_URL_MARCA_SEGUNDOS * MILISEGUNDOS_POR_SEGUNDO;
    expect(marca.urlsExpiranEn?.getTime()).toBeGreaterThanOrEqual(antes + vigenciaMs);
    expect(marca.urlsExpiranEn?.getTime()).toBeLessThan(antes + vigenciaMs + HOLGURA_MS);
    expect((await resolver('chifa-f1.sazonpos.pe')).marca).toMatchObject({ logoUrl: null, urlsExpiranEn: null });
  });

  it('acepta el host con mayúsculas y espacios', async () => {
    expect(await resolver('  Anticucheria-E1.SazonPos.pe ')).toMatchObject({ sitioId: sitioA.id });
  });

  it('un host desconocido da SITIO_NO_ENCONTRADO', async () => {
    expect(await errorDe(resolver('nadie.sazonpos.pe'))).toBe('SITIO_NO_ENCONTRADO');
    expect(await errorDe(resolver('no es un host'))).toBe('SITIO_NO_ENCONTRADO');
  });

  it('un dominio propio pendiente o retirado da SITIO_NO_ENCONTRADO', async () => {
    const pendiente = await entorno.en(tenantB, () => new RegistrarDominioPropio(entorno.dependencias).ejecutar(sitioB.id, 'www.chifa-f1.pe'));
    expect(await errorDe(resolver('www.chifa-f1.pe'))).toBe('SITIO_NO_ENCONTRADO');

    await entorno.en(tenantB, () => new RetirarDominio(entorno.dependencias).ejecutar(sitioB.id, pendiente.id));
    expect(await errorDe(resolver('www.chifa-f1.pe'))).toBe('SITIO_NO_ENCONTRADO');
  });
});
