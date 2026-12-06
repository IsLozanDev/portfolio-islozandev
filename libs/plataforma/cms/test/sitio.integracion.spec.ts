import { CambiarMarca, type CambiarMarcaComando } from '../src/application/cambiar-marca.js';
import { ConsultarDisponibilidad } from '../src/application/consultar-disponibilidad.js';
import { ConsultarSitios, ListarProductosConSitio } from '../src/application/consultar-sitios.js';
import { CrearSitio } from '../src/application/crear-sitio.js';
import type { VistaSitio } from '../src/application/vista-sitio.js';
import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { crearEntornoCms, DOMINIOS_BASE_POR_DEFECTO, type EntornoCms } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

describeConDb('TR-CMS: sitio y marca sobre PostgreSQL 16 (spec 83)', () => {
  let entorno: EntornoCms;
  let tenantA: string;
  let tenantB: string;
  let sitioA: VistaSitio;

  const crear = (tenantId: string, productoCodigo: string, subdominio: string) =>
    entorno.en(tenantId, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo, subdominio }));
  const cambiarMarca = (tenantId: string, sitioId: string, comando: CambiarMarcaComando) =>
    entorno.en(tenantId, () => new CambiarMarca(entorno.dependencias).ejecutar(sitioId, comando));
  const consultar = () => new ConsultarSitios(entorno.dependencias);
  const marcaBase = (version: number): CambiarMarcaComando => ({
    logoArchivoId: null,
    faviconArchivoId: null,
    colorPrimario: '#c0392b',
    colorSecundario: '#2c3e50',
    tipografia: 'Inter',
    version,
  });
  const errorDe = async (promesa: Promise<unknown>) => promesa.then(() => null, (error: { code?: string }) => error.code);

  beforeAll(async () => {
    entorno = await crearEntornoCms();
    tenantA = await entorno.tenant('a1', { REST: 'ACTIVA', PSI: 'PRUEBA', GYM: 'ACTIVA' });
    tenantB = await entorno.tenant('b1', { REST: 'ACTIVA', PSI: 'VENCIDA' });
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    entorno.auditados.length = 0;
    Object.assign(entorno.dominiosBase, DOMINIOS_BASE_POR_DEFECTO);
  });

  describe('CrearSitio', () => {
    it('TR-CA-289: con REST vigente crea «donlucho» con su subdominio ACTIVO, la marca por defecto, evento y auditoría', async () => {
      sitioA = await crear(tenantA, 'REST', 'donlucho');

      expect(sitioA).toMatchObject({ productoCodigo: 'REST', subdominio: 'donlucho', idioma: 'es-PE', activo: true, version: 1 });
      expect(sitioA.dominios).toEqual([
        expect.objectContaining({ host: 'donlucho.sazonpos.pe', tipo: 'SUBDOMINIO', estado: 'ACTIVO', registrosDns: [] }),
      ]);
      expect(sitioA.marca).toMatchObject({ colorPrimario: '#047857', tipografia: 'Roboto', logoUrl: null, urlsExpiranEn: null });
      expect(await entorno.outbox(tenantA)).toEqual([
        {
          event_type: EVENTOS_CMS.sitioCreado,
          aggregate_id: sitioA.id,
          payload: { sitio_id: sitioA.id, producto_codigo: 'REST', subdominio: 'donlucho', host: 'donlucho.sazonpos.pe' },
        },
      ]);
      expect(entorno.auditados).toEqual([
        expect.objectContaining({ accion: 'cms.sitio.crear', entidadTipo: 'cms_sitio', entidadId: sitioA.id }),
      ]);
      const [fila] = await entorno.dataSource.query(`SELECT estado, activado_en FROM cms.dominio WHERE host = 'donlucho.sazonpos.pe'`);
      expect(fila.estado).toBe('ACTIVO');
      expect(fila.activado_en).not.toBeNull();
    });

    it('TR-CA-291: «donlucho» ya usado por otro tenant da SUBDOMINIO_NO_DISPONIBLE y no deja rastro', async () => {
      const outboxAntes = await entorno.outbox(tenantB);
      expect(await errorDe(crear(tenantB, 'REST', 'donlucho'))).toBe('SUBDOMINIO_NO_DISPONIBLE');
      expect(await entorno.outbox(tenantB)).toEqual(outboxAntes);
      expect(entorno.auditados).toEqual([]);
    });

    it('si dos crean el mismo subdominio a la vez, el índice único responde SUBDOMINIO_NO_DISPONIBLE', async () => {
      const lecturaReal = entorno.dependencias.lecturaPublica;
      entorno.dependencias.lecturaPublica = { ...lecturaReal, subdominioOcupado: async () => false };
      try {
        expect(await errorDe(crear(tenantB, 'REST', 'donlucho'))).toBe('SUBDOMINIO_NO_DISPONIBLE');
      } finally {
        entorno.dependencias.lecturaPublica = lecturaReal;
      }
      const [{ sitios }] = await entorno.dataSource.query('SELECT count(*)::int AS sitios FROM cms.sitio WHERE tenant_id = $1', [tenantB]);
      expect(sitios).toBe(0);
    });

    it('un segundo sitio del mismo producto da SITIO_YA_EXISTE', async () => {
      expect(await errorDe(crear(tenantA, 'REST', 'otro-sitio'))).toBe('SITIO_YA_EXISTE');
    });

    it.each([
      ['un producto sin dominio base (GYM)', 'GYM'],
      ['un producto sin suscripción (LIB)', 'LIB'],
      ['un código que no es producto', 'XYZ'],
    ])('%s da PRODUCTO_SIN_SITIO', async (_caso, productoCodigo) => {
      expect(await errorDe(crear(tenantA, productoCodigo, 'nuevo-sitio'))).toBe('PRODUCTO_SIN_SITIO');
    });

    it('una suscripción VENCIDA da PRODUCTO_SIN_SITIO', async () => {
      expect(await errorDe(crear(tenantB, 'PSI', 'consultorio-b'))).toBe('PRODUCTO_SIN_SITIO');
    });

    it('un subdominio reservado o con formato inválido se rechaza antes de abrir la transacción', async () => {
      expect(await errorDe(crear(tenantB, 'REST', 'www'))).toBe('SUBDOMINIO_NO_DISPONIBLE');
      expect(await errorDe(crear(tenantB, 'REST', 'Don-Lucho'))).toBe('SUBDOMINIO_INVALIDO');
    });
  });

  describe('ConsultarDisponibilidad', () => {
    it.each([
      ['donlucho', { disponible: false, motivo: 'EN_USO' }],
      ['soporte', { disponible: false, motivo: 'RESERVADO' }],
      ['ab', { disponible: false, motivo: 'FORMATO_INVALIDO' }],
      ['la-casona', { disponible: true }],
    ])('%s → %o, mirando los sitios de todos los tenants', async (subdominio, esperado) => {
      expect(await entorno.en(tenantB, () => new ConsultarDisponibilidad(entorno.dependencias).ejecutar(subdominio))).toEqual(esperado);
    });
  });

  describe('ConsultarSitios y ListarProductosConSitio', () => {
    it('cada tenant ve solo sus sitios; el de otro tenant da SITIO_NO_ENCONTRADO (TR-RNF-010)', async () => {
      expect(await entorno.en(tenantA, () => consultar().listar())).toEqual([expect.objectContaining({ id: sitioA.id })]);
      expect(await entorno.en(tenantB, () => consultar().listar())).toEqual([]);
      expect(await errorDe(entorno.en(tenantB, () => consultar().obtener(sitioA.id)))).toBe('SITIO_NO_ENCONTRADO');
      expect(await entorno.en(tenantA, () => consultar().obtener(sitioA.id))).toMatchObject({ id: sitioA.id, subdominio: 'donlucho' });
    });

    it('lista los productos vigentes con dominio base que todavía no tienen sitio, con su nombre de seg.producto', async () => {
      const listar = (tenantId: string) => entorno.en(tenantId, () => new ListarProductosConSitio(entorno.dependencias).ejecutar());
      expect(await listar(tenantA)).toEqual([{ productoCodigo: 'PSI', productoNombre: 'PsicoAgenda', dominioBase: 'psicoagenda.pe' }]);
      expect(await listar(tenantB)).toEqual([{ productoCodigo: 'REST', productoNombre: 'SazónPOS', dominioBase: 'sazonpos.pe' }]);
    });

    it('el sitio trae el nombre del producto; sin nombre registrado, el código (spec 83b)', async () => {
      expect(await entorno.en(tenantA, () => consultar().obtener(sitioA.id))).toMatchObject({ productoCodigo: 'REST', productoNombre: 'SazónPOS' });
      const nombreDe = (productoCodigo: string) =>
        entorno.dependencias.unidadDeTrabajo.run(() => entorno.dependencias.nombresProductos.nombreDe(productoCodigo));
      expect(await entorno.en(tenantA, () => nombreDe('GYM'))).toBe('GYM');
    });
  });

  describe('CambiarMarca', () => {
    const LOGO = '83000000-0000-7000-8000-00000000a001';
    const LOGO_PENDIENTE = '83000000-0000-7000-8000-00000000a002';
    const LOGO_DE_OTRO_SITIO = '83000000-0000-7000-8000-00000000a003';
    const FAVICON = '83000000-0000-7000-8000-00000000a004';
    const LOGO_DE_OTRO_TENANT = '83000000-0000-7000-8000-00000000a005';

    beforeAll(() => {
      entorno.archivos.set(LOGO, { tenantId: tenantA, categoria: 'CMS_LOGO', entidadTipo: 'CMS_SITIO', entidadId: sitioA.id, estado: 'DISPONIBLE' });
      entorno.archivos.set(LOGO_PENDIENTE, { tenantId: tenantA, categoria: 'CMS_LOGO', entidadTipo: 'CMS_SITIO', entidadId: sitioA.id, estado: 'EN_ANALISIS' });
      entorno.archivos.set(LOGO_DE_OTRO_SITIO, { tenantId: tenantA, categoria: 'CMS_LOGO', entidadTipo: 'CMS_SITIO', entidadId: tenantA, estado: 'DISPONIBLE' });
      entorno.archivos.set(FAVICON, { tenantId: tenantA, categoria: 'CMS_FAVICON', entidadTipo: 'CMS_SITIO', entidadId: sitioA.id, estado: 'DISPONIBLE' });
      entorno.archivos.set(LOGO_DE_OTRO_TENANT, { tenantId: tenantB, categoria: 'CMS_LOGO', entidadTipo: 'CMS_SITIO', entidadId: sitioA.id, estado: 'DISPONIBLE' });
    });

    it.each([
      ['de otro sitio', { logoArchivoId: LOGO_DE_OTRO_SITIO }],
      ['que no está DISPONIBLE', { logoArchivoId: LOGO_PENDIENTE }],
      ['de otro tenant', { logoArchivoId: LOGO_DE_OTRO_TENANT }],
      ['de otra categoría', { logoArchivoId: FAVICON }],
      ['que no existe', { faviconArchivoId: '83000000-0000-7000-8000-00000000a0ff' }],
    ])('un archivo %s da MARCA_INVALIDA y no cambia nada', async (_caso, archivos) => {
      expect(await errorDe(cambiarMarca(tenantA, sitioA.id, { ...marcaBase(1), ...archivos }))).toBe('MARCA_INVALIDA');
      expect(await entorno.en(tenantA, () => consultar().obtener(sitioA.id))).toMatchObject({ version: 1 });
    });

    it('guarda logo, favicon, colores y tipografía, firma las URL, publica cms.marca.actualizada y audita antes y después', async () => {
      const resultado = await cambiarMarca(tenantA, sitioA.id, { ...marcaBase(1), logoArchivoId: LOGO, faviconArchivoId: FAVICON, colorPrimario: '#C0392B' });

      expect(resultado.advertencias).toEqual([]);
      expect(resultado.sitio).toMatchObject({ version: 2 });
      expect(resultado.sitio.marca).toMatchObject({
        colorPrimario: '#c0392b',
        tipografia: 'Inter',
        logoArchivoId: LOGO,
        logoUrl: `https://almacen.test/${LOGO}`,
        faviconUrl: `https://almacen.test/${FAVICON}`,
      });
      expect(resultado.sitio.marca.urlsExpiranEn).toBeInstanceOf(Date);
      const eventos = await entorno.outbox(tenantA);
      expect(eventos.at(-1)).toEqual({ event_type: EVENTOS_CMS.marcaActualizada, aggregate_id: sitioA.id, payload: { sitio_id: sitioA.id, producto_codigo: 'REST' } });
      expect(entorno.auditados).toEqual([
        expect.objectContaining({
          accion: 'cms.marca.cambiar',
          antes: expect.objectContaining({ color_primario: '#047857', logo_archivo_id: null }),
          despues: expect.objectContaining({ color_primario: '#c0392b', logo_archivo_id: LOGO }),
        }),
      ]);
    });

    it('un primario sin contraste se guarda y trae CONTRASTE_INSUFICIENTE (TR-RNF-019)', async () => {
      const resultado = await cambiarMarca(tenantA, sitioA.id, { ...marcaBase(2), logoArchivoId: LOGO, faviconArchivoId: FAVICON, colorPrimario: '#f5a623' });
      expect(resultado.sitio).toMatchObject({ version: 3, marca: expect.objectContaining({ colorPrimario: '#f5a623' }) });
      expect(resultado.advertencias).toEqual([{ codigo: 'CONTRASTE_INSUFICIENTE', campo: 'color_primario', color: '#f5a623', contraste: 2.03 }]);
    });

    it('conservar un archivo ya guardado no lo vuelve a validar', async () => {
      const logoDisponible = { tenantId: tenantA, categoria: 'CMS_LOGO', entidadTipo: 'CMS_SITIO', entidadId: sitioA.id, estado: 'DISPONIBLE' };
      entorno.archivos.set(LOGO, { ...logoDisponible, estado: 'CUARENTENA' });
      try {
        const resultado = await cambiarMarca(tenantA, sitioA.id, { ...marcaBase(3), logoArchivoId: LOGO, faviconArchivoId: FAVICON });
        expect(resultado.sitio.marca).toMatchObject({ logoArchivoId: LOGO, logoUrl: null });
      } finally {
        entorno.archivos.set(LOGO, logoDisponible);
      }
    });

    it('guardar con una versión vieja da CONFLICTO_VERSION', async () => {
      expect(await errorDe(cambiarMarca(tenantA, sitioA.id, marcaBase(1)))).toBe('CONFLICTO_VERSION');
    });

    it('el sitio de otro tenant da SITIO_NO_ENCONTRADO', async () => {
      expect(await errorDe(cambiarMarca(tenantB, sitioA.id, marcaBase(4)))).toBe('SITIO_NO_ENCONTRADO');
    });
  });
});
