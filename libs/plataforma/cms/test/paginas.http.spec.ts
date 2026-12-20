import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication, Provider } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { PERMISO, PermisoGuard } from '@vitrina/plataforma/seguridad';
import { ConsultarPaginas } from '../src/application/consultar-paginas.js';
import { CrearPagina } from '../src/application/crear-pagina.js';
import { DescartarBorrador } from '../src/application/descartar-borrador.js';
import { EliminarPagina } from '../src/application/eliminar-pagina.js';
import { GuardarBorrador } from '../src/application/guardar-borrador.js';
import { ListarSitiosDePaginas, type SitioDePaginas } from '../src/application/listar-sitios-de-paginas.js';
import { ListarTiposBloque } from '../src/application/listar-tipos-bloque.js';
import { TIPOS_BLOQUE } from '../src/application/ports/tipos-bloque.js';
import { DespublicarPagina, MarcarPortada, PublicarPagina } from '../src/application/publicacion-paginas.js';
import type { DetallePagina } from '../src/application/vista-pagina.js';
import { CmsModule, type CmsOpciones } from '../src/cms.module.js';
import { exigirFondo } from '../src/domain/bloques/fondo.js';
import { RegistroTiposBloque } from '../src/domain/bloques/tipo-bloque.js';
import { TIPO_BLOQUE_SUCURSALES } from '../src/domain/bloques/tipo-sucursales.js';
import { TIPOS_BLOQUE_ESTATICOS } from '../src/domain/bloques/tipos-estaticos.js';
import {
  BloqueInvalidoError,
  ConflictoVersionPaginaError,
  LimitePaginasError,
  PaginaEsPortadaError,
  PaginaNoEncontradaError,
  PaginaNoPublicadaError,
  PaginaSinBloquesError,
  PaginaYaPublicadaError,
  SinBorradorError,
  SitioNoEncontradoError,
  SlugEnUsoError,
  SlugFijoError,
} from '../src/domain/errores.js';
import { PERMISOS_CMS } from '../src/domain/permisos-cms.js';
import { PaginasController } from '../src/interface/paginas.controller.js';
import { TiposBloqueController } from '../src/interface/tipos-bloque.controller.js';
import { TIPO_BLOQUE_DE_PRUEBA } from './support/tipo-bloque-de-prueba.js';

const TENANT = '84000000-0000-7000-8000-000000000001';
const SURCO = '84000000-0000-7000-8000-000000000102';
const ANA = '84000000-0000-7000-8000-000000000901';
const SITIO = '84000000-0000-7000-8000-0000000000a1';
const PAGINA = '84000000-0000-7000-8000-0000000000b1';
const BLOQUE = '84000000-0000-7000-8000-0000000000c1';
const IMAGEN = '84000000-0000-7000-8000-0000000000d1';
const MFA_MAX_EDAD_SEG = 900;
const CREADA = new Date('2026-12-19T15:00:00.000Z');
const EXPIRA = new Date('2026-12-19T15:05:00.000Z');

const bloqueTexto = { id: BLOQUE, tipo: 'texto', contenido: { cuerpo: 'Atendemos de lunes a sábado.' }, ancla: 'horario', fondo: '#1e6fd9' as const };

const pagina: DetallePagina = {
  id: PAGINA,
  sitioId: SITIO,
  slug: 'especialistas',
  titulo: 'Nuestros especialistas',
  estado: 'PUBLICADA',
  esPortada: false,
  versionPublicada: 1,
  publicadaEn: CREADA,
  tieneBorrador: true,
  actualizadoEn: CREADA,
  version: 3,
  borrador: { numero: 2, titulo: 'Nuestros especialistas', bloques: [bloqueTexto] },
  publicada: { numero: 1, titulo: 'Especialistas', bloques: [bloqueTexto] },
  imagenes: [{ archivoId: IMAGEN, url: 'https://almacen.test/imagen' }],
  urlsExpiranEn: EXPIRA,
};

const sitioDePaginas: SitioDePaginas = {
  id: SITIO,
  productoCodigo: 'PSI',
  productoNombre: 'PsicoAgenda',
  host: 'consultorio.psicoagenda.pe',
  marca: {
    colorPrimario: '#047857',
    colorSecundario: '#065f46',
    tipografia: 'Inter',
    logoArchivoId: IMAGEN,
    faviconArchivoId: null,
    logoUrl: 'https://almacen.test/logo',
    faviconUrl: null,
    urlsExpiranEn: EXPIRA,
  },
  marco: { nombre: 'Consultorio Rivera', navegacion: [], legales: {} },
};

const borradorValido = { titulo: 'Nuestros especialistas', slug: 'especialistas', bloques: [bloqueTexto], version: 3 };

/** Hace lo que deja AutenticacionGuard: el principal del token. */
class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    contexto.switchToHttp().getRequest().principal = { usuarioId: ANA, tenantId: TENANT, tipo: 'INTERNO', aal: 'aal1', sesionId: 'sesion', amr: [] };
    return true;
  }
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

function errorDe(accion: () => unknown): Error {
  try {
    accion();
  } catch (error) {
    return error as Error;
  }
  throw new Error('se esperaba un error');
}

describe('HTTP /v1/cms páginas y tipos de bloque (spec 84)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  let fallo: Error | null;
  const llamadas: unknown[][] = [];
  const http = () => request(app.getHttpServer());
  const conSucursal = <T extends { set(nombre: string, valor: string): T }>(peticion: T) => peticion.set('X-Sucursal-Id', SURCO);

  const casoDeUso = <T>(respuesta: T) => ({
    ejecutar: async (...argumentos: unknown[]) => {
      llamadas.push(argumentos);
      if (fallo) throw fallo;
      return respuesta;
    },
  });

  const rutasDeLectura = () => [
    conSucursal(http().get('/v1/cms/tipos-bloque')),
    conSucursal(http().get('/v1/cms/sitios-de-paginas')),
    conSucursal(http().get(`/v1/cms/sitios/${SITIO}/paginas`)),
    conSucursal(http().get(`/v1/cms/paginas/${PAGINA}`)),
  ];
  const rutasDeEdicion = () => [
    conSucursal(http().post(`/v1/cms/sitios/${SITIO}/paginas`)).send({ titulo: 'Especialistas', slug: 'especialistas' }),
    conSucursal(http().put(`/v1/cms/paginas/${PAGINA}/borrador`)).send(borradorValido),
    conSucursal(http().delete(`/v1/cms/paginas/${PAGINA}/borrador`)),
    conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/publicar`)).send({ version: 3 }),
    conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/despublicar`)).send({ version: 3 }),
    conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/portada`)).send({ version: 3 }),
    conSucursal(http().delete(`/v1/cms/paginas/${PAGINA}`)),
  ];

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [PaginasController, TiposBloqueController],
      providers: [
        {
          provide: ListarTiposBloque,
          useValue: new ListarTiposBloque({ tiposBloque: new RegistroTiposBloque([...TIPOS_BLOQUE_ESTATICOS, TIPO_BLOQUE_SUCURSALES, TIPO_BLOQUE_DE_PRUEBA]) }),
        },
        { provide: ListarSitiosDePaginas, useValue: casoDeUso([sitioDePaginas]) },
        { provide: ConsultarPaginas, useValue: { listar: casoDeUso([pagina]).ejecutar, obtener: casoDeUso(pagina).ejecutar } },
        { provide: CrearPagina, useValue: casoDeUso(pagina) },
        { provide: GuardarBorrador, useValue: casoDeUso(pagina) },
        { provide: DescartarBorrador, useValue: casoDeUso(pagina) },
        { provide: PublicarPagina, useValue: casoDeUso(pagina) },
        { provide: DespublicarPagina, useValue: casoDeUso(pagina) },
        { provide: MarcarPortada, useValue: casoDeUso(pagina) },
        { provide: EliminarPagina, useValue: casoDeUso(undefined) },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async () => false } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: TENANT }), run: (_alcance, trabajo) => trabajo() };
    app.useGlobalGuards(new PrincipalDePrueba(), new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG));
    app.setGlobalPrefix('v1');
    await app.init();
  });

  afterAll(() => app?.close());

  beforeEach(() => {
    permisosDelActor = [PERMISOS_CMS.consultarPaginas, PERMISOS_CMS.editarPaginas];
    fallo = null;
    llamadas.length = 0;
  });

  describe('permisos', () => {
    it('sin permisos las once rutas dan 403 SIN_PERMISO y no llegan al caso de uso', async () => {
      permisosDelActor = [PERMISOS_CMS.consultar, PERMISOS_CMS.configurar];
      const respuestas = await Promise.all([...rutasDeLectura(), ...rutasDeEdicion()]);
      expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual(Array(11).fill([403, 'SIN_PERMISO']));
      expect(llamadas).toEqual([]);
    });

    it('con solo plat.pagina.consultar las lecturas responden y las ediciones dan 403', async () => {
      permisosDelActor = [PERMISOS_CMS.consultarPaginas];
      const lecturas = await Promise.all(rutasDeLectura());
      const ediciones = await Promise.all(rutasDeEdicion());
      expect(lecturas.map((respuesta) => respuesta.status)).toEqual([200, 200, 200, 200]);
      expect(ediciones.map((respuesta) => respuesta.status)).toEqual(Array(7).fill(403));
    });

    it('cada ruta declara su permiso', () => {
      const reflector = new Reflector();
      const permisoDe = (metodo: keyof PaginasController) => reflector.get(PERMISO, PaginasController.prototype[metodo]);
      expect(reflector.get(PERMISO, TiposBloqueController.prototype.listar)).toBe(PERMISOS_CMS.consultarPaginas);
      expect((['sitios', 'listar', 'obtener'] as const).map(permisoDe)).toEqual(Array(3).fill(PERMISOS_CMS.consultarPaginas));
      expect((['crear', 'guardar', 'descartar', 'publicar', 'despublicar', 'portada', 'eliminar'] as const).map(permisoDe)).toEqual(
        Array(7).fill(PERMISOS_CMS.editarPaginas),
      );
    });
  });

  describe('respuestas', () => {
    it('TR-CA-294: GET /tipos-bloque lista los estáticos, plat.sucursales dinámico con title y el tipo de un producto', async () => {
      const respuesta = await conSucursal(http().get('/v1/cms/tipos-bloque'));

      expect(respuesta.status).toBe(200);
      const codigos = respuesta.body.map((tipo: { codigo: string }) => tipo.codigo);
      expect(codigos).toEqual([...TIPOS_BLOQUE_ESTATICOS.map((tipo) => tipo.codigo), 'plat.sucursales', 'rest.carta']);
      const sucursales = respuesta.body.find((tipo: { codigo: string }) => tipo.codigo === 'plat.sucursales');
      expect(sucursales).toMatchObject({ dinamico: true, esquema: { properties: { mostrar_mapa: { type: 'boolean', title: expect.any(String) } } } });
      expect(respuesta.body.find((tipo: { codigo: string }) => tipo.codigo === 'hero')).toMatchObject({ dinamico: false });
    });

    it('GET /sitios-de-paginas devuelve host y marca en snake_case', async () => {
      const respuesta = await conSucursal(http().get('/v1/cms/sitios-de-paginas'));
      expect(respuesta.body).toEqual([
        {
          id: SITIO,
          producto_codigo: 'PSI',
          producto_nombre: 'PsicoAgenda',
          host: 'consultorio.psicoagenda.pe',
          marca: {
            color_primario: '#047857',
            color_secundario: '#065f46',
            tipografia: 'Inter',
            logo_url: 'https://almacen.test/logo',
            urls_expiran_en: EXPIRA.toISOString(),
          },
          marco: { nombre: 'Consultorio Rivera', navegacion: [], legales: {} },
        },
      ]);
    });

    it('GET /sitios/{id}/paginas devuelve el resumen y GET /paginas/{id} el detalle con borrador, publicada e imágenes', async () => {
      const lista = await conSucursal(http().get(`/v1/cms/sitios/${SITIO}/paginas`));
      const detalle = await conSucursal(http().get(`/v1/cms/paginas/${PAGINA}`));

      const resumen = {
        id: PAGINA,
        slug: 'especialistas',
        titulo: 'Nuestros especialistas',
        estado: 'PUBLICADA',
        es_portada: false,
        version_publicada: 1,
        publicada_en: CREADA.toISOString(),
        tiene_borrador: true,
        actualizado_en: CREADA.toISOString(),
        version: 3,
      };
      expect(lista.body).toEqual([resumen]);
      expect(detalle.body).toEqual({
        ...resumen,
        borrador: { numero: 2, titulo: 'Nuestros especialistas', bloques: [bloqueTexto] },
        publicada: { numero: 1, titulo: 'Especialistas', bloques: [bloqueTexto] },
        imagenes: [{ archivo_id: IMAGEN, url: 'https://almacen.test/imagen' }],
        urls_expiran_en: EXPIRA.toISOString(),
      });
      expect(llamadas).toEqual([[SITIO], [PAGINA]]);
    });

    it('POST /sitios/{id}/paginas responde 201 y DELETE /paginas/{id} 204 sin cuerpo', async () => {
      const creada = await conSucursal(http().post(`/v1/cms/sitios/${SITIO}/paginas`)).send({ titulo: '  Especialistas ', slug: 'especialistas' });
      const eliminada = await conSucursal(http().delete(`/v1/cms/paginas/${PAGINA}`));

      expect([creada.status, eliminada.status, eliminada.text]).toEqual([201, 204, '']);
      expect(llamadas).toEqual([[SITIO, { titulo: 'Especialistas', slug: 'especialistas' }], [PAGINA]]);
    });

    it('guardar, descartar, publicar, despublicar y portada responden 200 con la página', async () => {
      const respuestas = await Promise.all(rutasDeEdicion().slice(1, 6));

      expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.id])).toEqual(Array(5).fill([200, PAGINA]));
      expect(llamadas).toEqual([
        [PAGINA, borradorValido],
        [PAGINA],
        [PAGINA, 3],
        [PAGINA, 3],
        [PAGINA, 3],
      ]);
    });
  });

  describe('errores', () => {
    it('una entrada inválida da 400 SOLICITUD_INVALIDA sin llegar al caso de uso', async () => {
      const respuestas = await Promise.all([
        conSucursal(http().get('/v1/cms/sitios/no-es-uuid/paginas')),
        conSucursal(http().get('/v1/cms/paginas/no-es-uuid')),
        conSucursal(http().post(`/v1/cms/sitios/${SITIO}/paginas`)).send({ titulo: 'Ab', slug: 'ab' }),
        conSucursal(http().post(`/v1/cms/sitios/${SITIO}/paginas`)).send({ titulo: 'x'.repeat(121), slug: 'largo' }),
        conSucursal(http().put(`/v1/cms/paginas/${PAGINA}/borrador`)).send({ ...borradorValido, version: undefined }),
        conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/publicar`)).send({}),
        conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/portada`)).send({ version: -1 }),
      ]);
      expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual(Array(7).fill([400, 'SOLICITUD_INVALIDA']));
      expect(llamadas).toEqual([]);
    });

    it('BLOQUE_INVALIDO responde 422 con el índice y el campo del bloque', async () => {
      fallo = new BloqueInvalidoError(1, 'contenido/titulo', 'es obligatorio');
      const respuesta = await conSucursal(http().put(`/v1/cms/paginas/${PAGINA}/borrador`)).send(borradorValido);

      expect(respuesta.status).toBe(422);
      expect(respuesta.body).toEqual({ codigo: 'BLOQUE_INVALIDO', mensaje: 'Bloque 2, contenido/titulo: es obligatorio', indice: 1, campo: 'contenido/titulo' });
    });

    it('un fondo inválido responde 422 BLOQUE_INVALIDO con el índice y campo: "fondo"', async () => {
      fallo = errorDe(() => exigirFondo('rojo', 2));
      const respuesta = await conSucursal(http().put(`/v1/cms/paginas/${PAGINA}/borrador`)).send(borradorValido);

      expect(respuesta.status).toBe(422);
      expect(respuesta.body).toMatchObject({ codigo: 'BLOQUE_INVALIDO', indice: 2, campo: 'fondo' });
    });

    it.each([
      [new SitioNoEncontradoError(), 404, 'SITIO_NO_ENCONTRADO'],
      [new SlugEnUsoError(), 409, 'SLUG_EN_USO'],
      [new LimitePaginasError(200), 422, 'LIMITE_PAGINAS'],
    ])('crear: %s responde %i %s', async (error, estado, codigo) => {
      fallo = error;
      const respuesta = await conSucursal(http().post(`/v1/cms/sitios/${SITIO}/paginas`)).send({ titulo: 'Especialistas', slug: 'especialistas' });
      expect([respuesta.status, respuesta.body]).toEqual([estado, { codigo, mensaje: error.message }]);
    });

    it.each([
      [new PaginaNoEncontradaError(), 404, 'PAGINA_NO_ENCONTRADA'],
      [new ConflictoVersionPaginaError(), 409, 'CONFLICTO_VERSION'],
      [new SlugFijoError(), 422, 'SLUG_FIJO'],
    ])('guardar: %s responde %i %s', async (error, estado, codigo) => {
      fallo = error;
      const respuesta = await conSucursal(http().put(`/v1/cms/paginas/${PAGINA}/borrador`)).send(borradorValido);
      expect([respuesta.status, respuesta.body.codigo]).toEqual([estado, codigo]);
    });

    it.each([
      ['borrador', () => conSucursal(http().delete(`/v1/cms/paginas/${PAGINA}/borrador`)), new SinBorradorError(), 409, 'SIN_BORRADOR'],
      ['publicar', () => conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/publicar`)).send({ version: 3 }), new PaginaSinBloquesError(), 422, 'PAGINA_SIN_BLOQUES'],
      ['despublicar', () => conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/despublicar`)).send({ version: 3 }), new PaginaEsPortadaError(), 409, 'PAGINA_ES_PORTADA'],
      [
        'portada',
        () => conSucursal(http().post(`/v1/cms/paginas/${PAGINA}/portada`)).send({ version: 3 }),
        new PaginaNoPublicadaError('marcar como portada'),
        409,
        'PAGINA_NO_PUBLICADA',
      ],
      ['eliminar', () => conSucursal(http().delete(`/v1/cms/paginas/${PAGINA}`)), new PaginaYaPublicadaError(), 409, 'PAGINA_YA_PUBLICADA'],
    ])('%s: responde %#', async (_ruta, peticion, error, estado, codigo) => {
      fallo = error;
      const respuesta = await peticion();
      expect([respuesta.status, respuesta.body.codigo]).toEqual([estado, codigo]);
    });
  });

  it('todas las rutas están en OpenAPI con sus códigos de error', () => {
    const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
    const codigos = (ruta: string, metodo: 'get' | 'post' | 'put' | 'delete') => Object.keys(documento.paths[ruta]?.[metodo]?.responses ?? {}).sort();
    expect(Object.keys(documento.paths).sort()).toEqual([
      '/v1/cms/paginas/{id}',
      '/v1/cms/paginas/{id}/borrador',
      '/v1/cms/paginas/{id}/despublicar',
      '/v1/cms/paginas/{id}/portada',
      '/v1/cms/paginas/{id}/publicar',
      '/v1/cms/sitios-de-paginas',
      '/v1/cms/sitios/{id}/paginas',
      '/v1/cms/tipos-bloque',
    ]);
    expect(codigos('/v1/cms/sitios/{id}/paginas', 'post')).toEqual(['201', '400', '401', '403', '404', '409', '422']);
    expect(codigos('/v1/cms/paginas/{id}/borrador', 'put')).toEqual(['200', '400', '401', '403', '404', '409', '422']);
    expect(codigos('/v1/cms/paginas/{id}/publicar', 'post')).toEqual(['200', '400', '401', '403', '404', '409', '422']);
    expect(codigos('/v1/cms/paginas/{id}', 'delete')).toEqual(['204', '400', '401', '403', '404', '409']);
    expect(codigos('/v1/cms/tipos-bloque', 'get')).toEqual(['200', '401', '403']);
  });

  it('BloqueDto documenta ancla y fondo como opcionales, con el enum de la marca o un #rrggbb', () => {
    const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
    const bloqueDto = documento.components?.schemas?.['BloqueDto'] as { properties: Record<string, Record<string, unknown>>; required: string[] };

    expect(bloqueDto.required).toEqual(['id', 'tipo', 'contenido']);
    expect(bloqueDto.properties['ancla']).toMatchObject({ type: 'string', maxLength: 40 });
    expect(bloqueDto.properties['fondo']?.['oneOf']).toEqual([
      { type: 'string', enum: ['ninguno', 'suave', 'primario', 'secundario'] },
      expect.objectContaining({ type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }),
    ]);
  });

  it('CmsModule registra en TIPOS_BLOQUE los estáticos, plat.sucursales y los que aporta un producto', () => {
    const modulo = CmsModule.registrarApi({ dataSource: {} as CmsOpciones['dataSource'], imports: [], tiposBloque: [TIPO_BLOQUE_DE_PRUEBA] });
    const proveedor = (modulo.providers ?? []).find((candidato: Provider) => typeof candidato === 'object' && 'provide' in candidato && candidato.provide === TIPOS_BLOQUE);

    expect(proveedor).toMatchObject({ useValue: [...TIPOS_BLOQUE_ESTATICOS, TIPO_BLOQUE_SUCURSALES, TIPO_BLOQUE_DE_PRUEBA] });
  });
});
