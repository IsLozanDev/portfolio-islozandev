import { AggregateRoot } from '@vitrina/plataforma/kernel';
import { TransicionDominioInvalidaError } from './errores.js';
import { AGREGADO_DOMINIO, EVENTOS_CMS, VERSION_ESQUEMA_CMS, type DominioCambiado } from './eventos-cms.js';
import type { Host } from './host.js';
import { PLAZO_VERIFICACION_DNS_MS } from './plazos.js';

export const ESTADOS_DOMINIO = ['PENDIENTE_DNS', 'VERIFICADO', 'ACTIVO', 'ERROR', 'RETIRADO'] as const;
export type EstadoDominio = (typeof ESTADOS_DOMINIO)[number];

export const TIPOS_DOMINIO = ['SUBDOMINIO', 'PROPIO'] as const;
export type TipoDominio = (typeof TIPOS_DOMINIO)[number];

/** Un registro que el cliente crea en su DNS para apuntar y verificar el dominio propio. */
export interface RegistroDns {
  tipo: 'CNAME' | 'TXT';
  nombre: string;
  valor: string;
}

export const MENSAJE_PLAZO_VENCIDO = 'No se encontraron los registros DNS en 72 horas';

/** El subdominio nace con la versión 1, como el DEFAULT de `cms.dominio.version`: crearlo no publica evento. */
const VERSION_SUBDOMINIO = 1;
const ESTADOS_REINICIABLES: readonly EstadoDominio[] = ['PENDIENTE_DNS', 'ERROR'];

export interface DominioProps {
  tenantId: string;
  sitioId: string;
  /** No se guarda en `cms.dominio`: el repositorio lo lee del sitio. Va en los eventos. */
  productoCodigo: string;
  host: string;
  tipo: TipoDominio;
  estado: EstadoDominio;
  registrosDns: RegistroDns[];
  verificacionDesde: Date | null;
  ultimaVerificacionEn: Date | null;
  verificadoEn: Date | null;
  activadoEn: Date | null;
  ultimoError: string | null;
  creadoEn: Date;
  actualizadoEn: Date;
}

interface DatosBaseDominio {
  id: string;
  tenantId: string;
  sitioId: string;
  productoCodigo: string;
  host: Host;
  ahora: Date;
}

export interface DatosDominioPropio extends DatosBaseDominio {
  registrosDns: RegistroDns[];
}

/**
 * Un host que resuelve a un sitio. El subdominio de la plataforma nace `ACTIVO`; el propio sigue
 * `PENDIENTE_DNS → VERIFICADO → ACTIVO` o `PENDIENTE_DNS → ERROR`, y cualquiera pasa a `RETIRADO`. Solo `ACTIVO`
 * resuelve (TR-RN-042).
 */
export class Dominio extends AggregateRoot {
  private constructor(
    id: string,
    version: number,
    private readonly props: DominioProps,
  ) {
    super(id, version);
  }

  /** TR-CA-289: el comodín DNS y el TLS del dominio base son de la plataforma. */
  static subdominioActivo(datos: DatosBaseDominio): Dominio {
    return new Dominio(datos.id, VERSION_SUBDOMINIO, {
      ...propsIniciales(datos, 'SUBDOMINIO', 'ACTIVO'),
      activadoEn: datos.ahora,
    });
  }

  /** TR-CA-290: queda pendiente con los registros que el cliente debe crear. */
  static registrarPropio(datos: DatosDominioPropio): Dominio {
    const dominio = new Dominio(datos.id, 0, {
      ...propsIniciales(datos, 'PROPIO', 'PENDIENTE_DNS'),
      registrosDns: datos.registrosDns.map((registro) => ({ ...registro })),
      verificacionDesde: datos.ahora,
    });
    dominio.publicar(EVENTOS_CMS.dominioRegistrado);
    return dominio;
  }

  static reconstituir(id: string, version: number, props: DominioProps): Dominio {
    return new Dominio(id, version, { ...props, registrosDns: props.registrosDns.map((registro) => ({ ...registro })) });
  }

  /** Cada intento, del worker o manual, queda en `ultima_verificacion_en`. */
  registrarIntento(ahora: Date): void {
    this.props.ultimaVerificacionEn = ahora;
    this.tocar(ahora);
    this.bumpVersion();
  }

  marcarVerificado(ahora: Date): void {
    this.exigirEstado(['PENDIENTE_DNS'], 'verificar');
    this.props.estado = 'VERIFICADO';
    this.props.verificadoEn = ahora;
    this.tocar(ahora);
    this.bumpVersion();
  }

  activar(ahora: Date): void {
    this.exigirEstado(['VERIFICADO'], 'activar');
    this.props.estado = 'ACTIVO';
    this.props.activadoEn = ahora;
    this.tocar(ahora);
    this.publicar(EVENTOS_CMS.dominioActivado);
  }

  fallar(motivo: string, ahora: Date): void {
    this.exigirEstado(['PENDIENTE_DNS'], 'dar por fallido');
    this.props.estado = 'ERROR';
    this.props.ultimoError = motivo;
    this.tocar(ahora);
    this.publicar(EVENTOS_CMS.dominioFallido);
  }

  /** A las 72 h desde `verificacion_desde` sin verificar pasa a `ERROR`. Devuelve si venció. */
  vencerSiCorresponde(ahora: Date): boolean {
    if (!this.plazoVencido(ahora)) return false;
    this.fallar(MENSAJE_PLAZO_VENCIDO, ahora);
    return true;
  }

  /** «Verificar de nuevo»: vuelve a `PENDIENTE_DNS` y reinicia el plazo de 72 h. */
  reiniciarVerificacion(ahora: Date): void {
    this.exigirEstado(ESTADOS_REINICIABLES, 'verificar de nuevo');
    this.props.estado = 'PENDIENTE_DNS';
    this.props.verificacionDesde = ahora;
    this.props.ultimoError = null;
    this.tocar(ahora);
    this.bumpVersion();
  }

  /** Solo el dominio propio: cambiar el subdominio no entra en el spec 83. El host queda libre. */
  retirar(ahora: Date): void {
    if (this.props.tipo !== 'PROPIO' || this.props.estado === 'RETIRADO') {
      throw new TransicionDominioInvalidaError(this.props.estado, 'retirar');
    }
    this.props.estado = 'RETIRADO';
    this.tocar(ahora);
    this.publicar(EVENTOS_CMS.dominioRetirado);
  }

  plazoVencido(ahora: Date): boolean {
    if (this.props.estado !== 'PENDIENTE_DNS' || !this.props.verificacionDesde) return false;
    return ahora.getTime() - this.props.verificacionDesde.getTime() > PLAZO_VERIFICACION_DNS_MS;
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

  get host(): string {
    return this.props.host;
  }

  get tipo(): TipoDominio {
    return this.props.tipo;
  }

  get estado(): EstadoDominio {
    return this.props.estado;
  }

  get registrosDns(): readonly Readonly<RegistroDns>[] {
    return this.props.registrosDns;
  }

  get verificacionDesde(): Date | null {
    return this.props.verificacionDesde;
  }

  get ultimaVerificacionEn(): Date | null {
    return this.props.ultimaVerificacionEn;
  }

  get verificadoEn(): Date | null {
    return this.props.verificadoEn;
  }

  get activadoEn(): Date | null {
    return this.props.activadoEn;
  }

  get ultimoError(): string | null {
    return this.props.ultimoError;
  }

  get creadoEn(): Date {
    return this.props.creadoEn;
  }

  get actualizadoEn(): Date {
    return this.props.actualizadoEn;
  }

  private exigirEstado(permitidos: readonly EstadoDominio[], accion: string): void {
    if (!permitidos.includes(this.props.estado)) throw new TransicionDominioInvalidaError(this.props.estado, accion);
  }

  private tocar(ahora: Date): void {
    this.props.actualizadoEn = ahora;
  }

  private publicar(eventType: string): void {
    const payload: DominioCambiado = {
      dominio_id: this.id,
      sitio_id: this.props.sitioId,
      producto_codigo: this.props.productoCodigo,
      host: this.props.host,
      tipo: this.props.tipo,
    };
    this.raise({ eventType, aggregateType: AGREGADO_DOMINIO, schemaVersion: VERSION_ESQUEMA_CMS, payload });
  }
}

function propsIniciales(datos: DatosBaseDominio, tipo: TipoDominio, estado: EstadoDominio): DominioProps {
  return {
    tenantId: datos.tenantId,
    sitioId: datos.sitioId,
    productoCodigo: datos.productoCodigo,
    host: datos.host.valor,
    tipo,
    estado,
    registrosDns: [],
    verificacionDesde: null,
    ultimaVerificacionEn: null,
    verificadoEn: null,
    activadoEn: null,
    ultimoError: null,
    creadoEn: datos.ahora,
    actualizadoEn: datos.ahora,
  };
}
