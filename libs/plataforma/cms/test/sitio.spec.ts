import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { MARCA_POR_DEFECTO, Marca } from '../src/domain/marca.js';
import { MARCO_VACIO, MarcoSitio } from '../src/domain/marco.js';
import { IDIOMA_SITIO, Sitio } from '../src/domain/sitio.js';
import { Subdominio } from '../src/domain/subdominio.js';

const CREADO_EN = new Date('2026-12-01T10:00:00Z');
const EDITADO_EN = new Date('2026-12-02T10:00:00Z');

const crearSitio = () =>
  Sitio.crear({
    id: 'sitio-1',
    tenantId: 'tenant-a',
    productoCodigo: 'REST',
    subdominio: Subdominio.crear('donlucho'),
    dominioBase: 'sazonpos.pe',
    actor: 'usuario-1',
    ahora: CREADO_EN,
  });

describe('Sitio', () => {
  it('nace activo, en es-PE, con la marca por defecto, en versión 1 y publica cms.sitio.creado con su host', () => {
    const sitio = crearSitio();
    expect(sitio).toMatchObject({
      tenantId: 'tenant-a',
      productoCodigo: 'REST',
      subdominio: 'donlucho',
      idioma: IDIOMA_SITIO,
      activo: true,
      version: 1,
      creadoPor: 'usuario-1',
      actualizadoPor: 'usuario-1',
    });
    expect(sitio.marca).toBe(MARCA_POR_DEFECTO);
    expect(sitio.pullEvents()).toEqual([
      expect.objectContaining({
        eventType: EVENTOS_CMS.sitioCreado,
        aggregateType: 'cms_sitio',
        aggregateId: 'sitio-1',
        aggregateVersion: 1,
        payload: { sitio_id: 'sitio-1', producto_codigo: 'REST', subdominio: 'donlucho', host: 'donlucho.sazonpos.pe' },
      }),
    ]);
  });

  it('cambiar la marca sube la versión, registra quién y cuándo, y publica cms.marca.actualizada', () => {
    const sitio = crearSitio();
    sitio.pullEvents();
    const marca = Marca.crear({
      logoArchivoId: 'logo-1',
      faviconArchivoId: null,
      colorPrimario: '#c0392b',
      colorSecundario: '#2c3e50',
      tipografia: 'Inter',
    });
    sitio.cambiarMarca(marca, 'usuario-2', EDITADO_EN);
    expect(sitio.marca).toBe(marca);
    expect(sitio).toMatchObject({ version: 2, actualizadoPor: 'usuario-2', actualizadoEn: EDITADO_EN, creadoEn: CREADO_EN });
    expect(sitio.pullEvents()).toEqual([
      expect.objectContaining({ eventType: EVENTOS_CMS.marcaActualizada, payload: { sitio_id: 'sitio-1', producto_codigo: 'REST' } }),
    ]);
  });

  it('nace con el marco vacío', () => {
    expect(crearSitio().marco).toBe(MARCO_VACIO);
  });

  it('cambiar el marco sube la versión, registra quién y cuándo, y publica cms.marco.actualizado solo con ids', () => {
    const sitio = crearSitio();
    sitio.pullEvents();
    const marco = MarcoSitio.crear({ nombre: 'Pollería Don Lucho', contacto: { telefono: '01 555 0134' } });
    sitio.cambiarMarco(marco, 'usuario-2', EDITADO_EN);
    expect(sitio.marco).toBe(marco);
    expect(sitio).toMatchObject({ version: 2, actualizadoPor: 'usuario-2', actualizadoEn: EDITADO_EN });
    expect(sitio.pullEvents()).toEqual([
      expect.objectContaining({
        eventType: EVENTOS_CMS.marcoActualizado,
        aggregateType: 'cms_sitio',
        payload: { sitio_id: 'sitio-1', producto_codigo: 'REST' },
      }),
    ]);
  });

  it('reconstituir conserva la versión leída y no publica', () => {
    const original = crearSitio();
    const sitio = Sitio.reconstituir('sitio-1', 4, {
      tenantId: original.tenantId,
      productoCodigo: original.productoCodigo,
      subdominio: original.subdominio,
      idioma: original.idioma,
      marca: original.marca,
      marco: MARCO_VACIO,
      activo: true,
      creadoEn: CREADO_EN,
      creadoPor: 'usuario-1',
      actualizadoEn: CREADO_EN,
      actualizadoPor: 'usuario-1',
    });
    expect(sitio.version).toBe(4);
    expect(sitio.pullEvents()).toEqual([]);
  });
});
