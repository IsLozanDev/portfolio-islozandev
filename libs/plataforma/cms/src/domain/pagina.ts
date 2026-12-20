import { AggregateRoot } from '@vitrina/plataforma/kernel';
import type { Bloque } from './bloques/bloque.js';
import {
  PaginaEsPortadaError,
  PaginaNoPublicadaError,
  PaginaSinBloquesError,
  PaginaYaPublicadaError,
  SinBorradorError,
  SlugFijoError,
} from './errores.js';
import {
  AGREGADO_PAGINA,
  EVENTOS_CMS,
  VERSION_ESQUEMA_CMS,
  type PaginaDespublicada,
  type PaginaPublicada,
  type PortadaCambiada,
} from './eventos-cms.js';
import type { Slug } from './slug.js';

export const ESTADOS_PAGINA = ['BORRADOR', 'PUBLICADA', 'DESPUBLICADA'] as const;
export type EstadoPagina = (typeof ESTADOS_PAGINA)[number];
export type EstadoVersionPagina = 'BORRADOR' | 'PUBLICADA' | 'ARCHIVADA';

const PRIMERA_VERSION = 1;

/** Una versión de la página: su título y sus bloques. Inmutable: cada cambio crea otra instancia. */
export interface VersionPagina {
  id: string;
  numero: number;
  estado: EstadoVersionPagina;
  titulo: string;
  bloques: Bloque[];
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
  publicadaEn: Date | null;
  publicadaPor: string | null;
}

export interface PaginaProps {
  tenantId: string;
  sitioId: string;
  productoCodigo: string;
  slug: string;
  estado: EstadoPagina;
  esPortada: boolean;
  versionPublicada: number | null;
  primeraPublicacionEn: Date | null;
  publicadaEn: Date | null;
  /** El mayor número de versión que tuvo la página, archivadas incluidas. */
  ultimoNumeroVersion: number;
  borrador: VersionPagina | null;
  publicada: VersionPagina | null;
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
}

export interface Autoria {
  actor: string;
  ahora: Date;
}

export interface DatosCreacionPagina extends Autoria {
  id: string;
  versionId: string;
  tenantId: string;
  sitioId: string;
  productoCodigo: string;
  slug: Slug;
  titulo: string;
  esPortada: boolean;
}

export interface DatosBorrador extends Autoria {
  /** Id de la versión si hay que crear el borrador; se ignora si la página ya tiene uno. */
  versionId: string;
  titulo: string;
  slug: Slug;
  bloques: Bloque[];
}

/** Lo que una página publicada aporta al evento de cambio de portada. */
export interface PortadaAnterior {
  id: string;
  slug: string;
}

/**
 * Página de un sitio (TR-RF-120) con su borrador y su versión publicada. Una página tiene como máximo un borrador y una
 * publicada; las anteriores quedan archivadas. Despublicar no toca la versión: manda `estado`.
 */
export class Pagina extends AggregateRoot {
  private archivadaAlPublicar: VersionPagina | null = null;
  private borradorDescartado: string | null = null;

  private constructor(
    id: string,
    version: number,
    private readonly props: PaginaProps,
  ) {
    super(id, version);
  }

  /** Nace en borrador, con la versión 1 sin bloques. La primera página del sitio nace portada. */
  static crear(datos: DatosCreacionPagina): Pagina {
    const pagina = new Pagina(datos.id, 0, {
      tenantId: datos.tenantId,
      sitioId: datos.sitioId,
      productoCodigo: datos.productoCodigo,
      slug: datos.slug.valor,
      estado: 'BORRADOR',
      esPortada: datos.esPortada,
      versionPublicada: null,
      primeraPublicacionEn: null,
      publicadaEn: null,
      ultimoNumeroVersion: PRIMERA_VERSION,
      borrador: nuevaVersion(datos.versionId, PRIMERA_VERSION, datos.titulo, [], datos),
      publicada: null,
      creadoEn: datos.ahora,
      creadoPor: datos.actor,
      actualizadoEn: datos.ahora,
      actualizadoPor: datos.actor,
    });
    pagina.bumpVersion();
    return pagina;
  }

  static reconstituir(id: string, version: number, props: PaginaProps): Pagina {
    return new Pagina(id, version, { ...props });
  }

  /** Sobre una página publicada sin borrador, crea uno con el número siguiente: el sitio sigue mostrando la publicada. */
  guardarBorrador(datos: DatosBorrador): void {
    this.exigirSlugEditable(datos.slug);
    this.props.slug = datos.slug.valor;
    const actual = this.props.borrador;
    this.props.borrador = actual
      ? { ...actual, titulo: datos.titulo, bloques: datos.bloques, actualizadoEn: datos.ahora, actualizadoPor: datos.actor }
      : this.crearBorrador(datos);
    this.registrarCambio(datos);
  }

  /** Solo en una página ya publicada: la nunca publicada se elimina. */
  descartarBorrador(autoria: Autoria): void {
    if (!this.seHaPublicado) throw new PaginaNoPublicadaError('descartar el borrador de');
    if (!this.props.borrador) throw new SinBorradorError();
    this.borradorDescartado = this.props.borrador.id;
    this.props.borrador = null;
    this.registrarCambio(autoria);
  }

  /**
   * Congela el borrador como publicado y archiva el anterior. Sin borrador, una despublicada vuelve a publicarse con la
   * misma versión y una publicada no cambia (TR-RNF-008). Devuelve si hubo cambio.
   */
  publicar(autoria: Autoria): boolean {
    if (this.props.borrador) {
      this.publicarBorrador(this.props.borrador, autoria);
      return true;
    }
    if (this.props.estado === 'PUBLICADA') return false;
    if (this.props.estado === 'BORRADOR') throw new SinBorradorError();
    this.props.estado = 'PUBLICADA';
    this.props.publicadaEn = autoria.ahora;
    this.registrarPublicacion(autoria);
    return true;
  }

  /** Conserva la versión publicada. Devuelve si hubo cambio: repetido no publica evento. */
  despublicar(autoria: Autoria): boolean {
    if (this.props.esPortada) throw new PaginaEsPortadaError();
    if (!this.seHaPublicado) throw new PaginaNoPublicadaError('despublicar');
    if (this.props.estado === 'DESPUBLICADA') return false;
    this.props.estado = 'DESPUBLICADA';
    this.actualizar(autoria);
    const payload: PaginaDespublicada = {
      pagina_id: this.id,
      sitio_id: this.props.sitioId,
      producto_codigo: this.props.productoCodigo,
      slug: this.props.slug,
    };
    this.raise({ eventType: EVENTOS_CMS.paginaDespublicada, aggregateType: AGREGADO_PAGINA, schemaVersion: VERSION_ESQUEMA_CMS, payload });
    return true;
  }

  /** Exige que esté publicada. La anterior se desmarca con `quitarPortada` en la misma transacción. Devuelve si hubo cambio. */
  marcarPortada(anterior: PortadaAnterior | null, autoria: Autoria): boolean {
    if (this.props.estado !== 'PUBLICADA') throw new PaginaNoPublicadaError('marcar como portada');
    if (this.props.esPortada) return false;
    this.props.esPortada = true;
    this.actualizar(autoria);
    const payload: PortadaCambiada = {
      sitio_id: this.props.sitioId,
      producto_codigo: this.props.productoCodigo,
      pagina_id: this.id,
      slug: this.props.slug,
      pagina_anterior_id: anterior?.id ?? null,
      slug_anterior: anterior?.slug ?? null,
    };
    this.raise({ eventType: EVENTOS_CMS.portadaCambiada, aggregateType: AGREGADO_PAGINA, schemaVersion: VERSION_ESQUEMA_CMS, payload });
    return true;
  }

  quitarPortada(autoria: Autoria): void {
    this.props.esPortada = false;
    this.registrarCambio(autoria);
  }

  /** Solo se elimina una página nunca publicada que no es la portada. */
  exigirQuePuedaEliminarse(): void {
    if (this.props.esPortada) throw new PaginaEsPortadaError();
    if (this.seHaPublicado) throw new PaginaYaPublicadaError();
  }

  private exigirSlugEditable(slug: Slug): void {
    if (this.seHaPublicado && slug.valor !== this.props.slug) throw new SlugFijoError();
  }

  private crearBorrador(datos: DatosBorrador): VersionPagina {
    this.props.ultimoNumeroVersion += 1;
    return nuevaVersion(datos.versionId, this.props.ultimoNumeroVersion, datos.titulo, datos.bloques, datos);
  }

  private publicarBorrador(borrador: VersionPagina, autoria: Autoria): void {
    if (borrador.bloques.length === 0) throw new PaginaSinBloquesError();
    const anterior = this.props.publicada;
    this.archivadaAlPublicar = anterior ? { ...anterior, estado: 'ARCHIVADA' } : null;
    this.props.publicada = { ...borrador, estado: 'PUBLICADA', publicadaEn: autoria.ahora, publicadaPor: autoria.actor };
    this.props.borrador = null;
    this.props.estado = 'PUBLICADA';
    this.props.versionPublicada = borrador.numero;
    this.props.primeraPublicacionEn ??= autoria.ahora;
    this.props.publicadaEn = autoria.ahora;
    this.registrarPublicacion(autoria);
  }

  private registrarPublicacion(autoria: Autoria): void {
    this.actualizar(autoria);
    const payload: PaginaPublicada = {
      pagina_id: this.id,
      sitio_id: this.props.sitioId,
      producto_codigo: this.props.productoCodigo,
      slug: this.props.slug,
      version: this.props.versionPublicada ?? PRIMERA_VERSION,
      es_portada: this.props.esPortada,
    };
    this.raise({ eventType: EVENTOS_CMS.paginaPublicada, aggregateType: AGREGADO_PAGINA, schemaVersion: VERSION_ESQUEMA_CMS, payload });
  }

  /** Cambio sin evento: sube la versión para el bloqueo optimista. */
  private registrarCambio(autoria: Autoria): void {
    this.actualizar(autoria);
    this.bumpVersion();
  }

  private actualizar(autoria: Autoria): void {
    this.props.actualizadoEn = autoria.ahora;
    this.props.actualizadoPor = autoria.actor;
  }

  private get seHaPublicado(): boolean {
    return this.props.primeraPublicacionEn !== null;
  }

  get tenantId(): string {
    return this.props.tenantId;
  }

  get sitioId(): string {
    return this.props.sitioId;
  }

  get productoCodigo(): string {
    return this.props.productoCodigo;
  }

  get slug(): string {
    return this.props.slug;
  }

  get estado(): EstadoPagina {
    return this.props.estado;
  }

  get esPortada(): boolean {
    return this.props.esPortada;
  }

  get versionPublicada(): number | null {
    return this.props.versionPublicada;
  }

  get primeraPublicacionEn(): Date | null {
    return this.props.primeraPublicacionEn;
  }

  get publicadaEn(): Date | null {
    return this.props.publicadaEn;
  }

  get ultimoNumeroVersion(): number {
    return this.props.ultimoNumeroVersion;
  }

  get borrador(): VersionPagina | null {
    return this.props.borrador;
  }

  get publicada(): VersionPagina | null {
    return this.props.publicada;
  }

  /** El título de la versión de mayor número: el borrador si lo hay. */
  get titulo(): string {
    return (this.props.borrador ?? this.props.publicada)?.titulo ?? '';
  }

  /** La versión que dejó de estar publicada en esta operación, para que el repositorio la guarde como archivada. */
  get versionArchivada(): VersionPagina | null {
    return this.archivadaAlPublicar;
  }

  /** Id del borrador descartado en esta operación, para que el repositorio lo borre. */
  get borradorDescartadoId(): string | null {
    return this.borradorDescartado;
  }

  get creadoEn(): Date {
    return this.props.creadoEn;
  }

  get creadoPor(): string {
    return this.props.creadoPor;
  }

  get actualizadoEn(): Date {
    return this.props.actualizadoEn;
  }

  get actualizadoPor(): string {
    return this.props.actualizadoPor;
  }
}

function nuevaVersion(id: string, numero: number, titulo: string, bloques: Bloque[], autoria: Autoria): VersionPagina {
  return {
    id,
    numero,
    estado: 'BORRADOR',
    titulo,
    bloques,
    creadoEn: autoria.ahora,
    creadoPor: autoria.actor,
    actualizadoEn: autoria.ahora,
    actualizadoPor: autoria.actor,
    publicadaEn: null,
    publicadaPor: null,
  };
}
