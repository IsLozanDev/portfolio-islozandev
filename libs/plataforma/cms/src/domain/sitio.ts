import { AggregateRoot } from '@vitrina/plataforma/kernel';
import {
  AGREGADO_SITIO,
  EVENTOS_CMS,
  VERSION_ESQUEMA_CMS,
  type MarcaActualizada,
  type MarcoActualizado,
  type SitioCreado,
} from './eventos-cms.js';
import { MARCA_POR_DEFECTO, type Marca } from './marca.js';
import { MARCO_VACIO, type MarcoSitio } from './marco.js';
import type { Subdominio } from './subdominio.js';

/** Multi-idioma no entra en el spec 83: todo sitio nace y queda en español de Perú. */
export const IDIOMA_SITIO = 'es-PE';

export interface SitioProps {
  tenantId: string;
  productoCodigo: string;
  subdominio: string;
  idioma: string;
  marca: Marca;
  marco: MarcoSitio;
  activo: boolean;
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
}

export interface DatosCreacionSitio {
  id: string;
  tenantId: string;
  productoCodigo: string;
  subdominio: Subdominio;
  dominioBase: string;
  actor: string;
  ahora: Date;
}

/** El sitio público de un tenant para un producto (TR-RF-119). Uno por tenant y producto. */
export class Sitio extends AggregateRoot {
  private constructor(
    id: string,
    version: number,
    private readonly props: SitioProps,
  ) {
    super(id, version);
  }

  /** Nace con la marca por defecto y el marco vacío; su subdominio lo crea aparte `Dominio.subdominioActivo`. */
  static crear(datos: DatosCreacionSitio): Sitio {
    const sitio = new Sitio(datos.id, 0, {
      tenantId: datos.tenantId,
      productoCodigo: datos.productoCodigo,
      subdominio: datos.subdominio.valor,
      idioma: IDIOMA_SITIO,
      marca: MARCA_POR_DEFECTO,
      marco: MARCO_VACIO,
      activo: true,
      creadoEn: datos.ahora,
      creadoPor: datos.actor,
      actualizadoEn: datos.ahora,
      actualizadoPor: datos.actor,
    });
    const payload: SitioCreado = {
      sitio_id: datos.id,
      producto_codigo: datos.productoCodigo,
      subdominio: datos.subdominio.valor,
      host: datos.subdominio.hostBajo(datos.dominioBase),
    };
    sitio.raise({ eventType: EVENTOS_CMS.sitioCreado, aggregateType: AGREGADO_SITIO, schemaVersion: VERSION_ESQUEMA_CMS, payload });
    return sitio;
  }

  static reconstituir(id: string, version: number, props: SitioProps): Sitio {
    return new Sitio(id, version, { ...props });
  }

  cambiarMarca(marca: Marca, actor: string, ahora: Date): void {
    this.props.marca = marca;
    this.props.actualizadoEn = ahora;
    this.props.actualizadoPor = actor;
    const payload: MarcaActualizada = { sitio_id: this.id, producto_codigo: this.props.productoCodigo };
    this.raise({ eventType: EVENTOS_CMS.marcaActualizada, aggregateType: AGREGADO_SITIO, schemaVersion: VERSION_ESQUEMA_CMS, payload });
  }

  /** Que cada página enlazada sea del sitio y que el ancla exista lo comprueba el caso de uso: el agregado no ve las páginas. */
  cambiarMarco(marco: MarcoSitio, actor: string, ahora: Date): void {
    this.props.marco = marco;
    this.props.actualizadoEn = ahora;
    this.props.actualizadoPor = actor;
    const payload: MarcoActualizado = { sitio_id: this.id, producto_codigo: this.props.productoCodigo };
    this.raise({ eventType: EVENTOS_CMS.marcoActualizado, aggregateType: AGREGADO_SITIO, schemaVersion: VERSION_ESQUEMA_CMS, payload });
  }

  get tenantId(): string {
    return this.props.tenantId;
  }

  get productoCodigo(): string {
    return this.props.productoCodigo;
  }

  get subdominio(): string {
    return this.props.subdominio;
  }

  get idioma(): string {
    return this.props.idioma;
  }

  get marca(): Marca {
    return this.props.marca;
  }

  get marco(): MarcoSitio {
    return this.props.marco;
  }

  get activo(): boolean {
    return this.props.activo;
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
