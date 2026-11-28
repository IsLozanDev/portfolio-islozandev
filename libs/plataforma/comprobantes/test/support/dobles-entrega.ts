import type { TenantContext } from '@vitrina/plataforma/kernel';
import {
  PersonaSinCorreoError,
  type EnviarNotificacionComando,
  type EstadoMensaje,
  type NotificacionPort,
  type NotificacionRegistrada,
} from '@vitrina/plataforma/notificaciones';
import { EntregarComprobante } from '../../src/application/entregar-comprobante.js';
import type { RepositorioEntregas } from '../../src/application/ports/repositorio-entregas.js';
import type { Adquirente } from '../../src/domain/comprobante/adquirente.js';
import { Comprobante } from '../../src/domain/comprobante/comprobante.js';
import type { EstadoComprobante } from '../../src/domain/comprobante/tipo-comprobante.js';
import type { Entrega } from '../../src/domain/entrega/entrega.js';
import { RUC_EMPRESA } from './certificados.js';
import { comprobante, linea } from './comprobante-de-prueba.js';
import { ComprobantesMemoria } from './dobles-emision.js';
import { AuditoriaMemoria, ContextoFijo, EMPRESA, EmpresasMemoria, IdsEnOrden, RelojFijo, TENANT_A, UnidadDeTrabajoMemoria, USUARIO, type Transaccional } from './dobles.js';

export const PDF_A4 = '0193f3a0-0000-7000-8000-0000000000f1';
export const XML_FIRMADO = '0193f3a0-0000-7000-8000-0000000000f2';
export const CORREO_ANDINA = 'contabilidad@andina.pe';
export const PERSONA = '0193f3a0-0000-7000-8000-0000000000e1';
export const ADQUIRENTE_ANDINA: Adquirente = { tipoDocumento: 'RUC', numero: '20100070970', nombre: 'COMERCIAL ANDINA SAC', correo: CORREO_ANDINA, personaId: null };

/** NOT en memoria: idempotente por clave en el tenant, resuelve personas y descarta los destinos dados de baja. */
export class NotificacionesMemoria implements Pick<NotificacionPort, 'enviar'>, Transaccional {
  comandos: EnviarNotificacionComando[] = [];
  registradas = new Map<string, NotificacionRegistrada & { tenantId: string }>();
  readonly correosDePersona = new Map<string, string>();
  readonly conBaja = new Set<string>();
  private siguiente = 0;
  constructor(private readonly contexto: TenantContext) {}

  async enviar(comando: EnviarNotificacionComando): Promise<NotificacionRegistrada> {
    const clave = `${this.contexto.current().tenantId}|${comando.claveIdempotencia}`;
    const existente = this.registradas.get(clave);
    if (existente) return { ...sinTenant(existente), repetida: true };
    const correo = this.correoDe(comando);
    this.comandos.push(comando);
    this.siguiente += 1;
    const estado: EstadoMensaje = this.conBaja.has(correo) ? 'DESCARTADO' : 'ENCOLADO';
    const registrada = { mensajeId: `0193f3a0-0000-7000-8000-${String(this.siguiente).padStart(12, '0')}`, estado, repetida: false, destinoHash: `sha256:${correo}` };
    this.registradas.set(clave, { ...registrada, tenantId: this.contexto.current().tenantId });
    return registrada;
  }

  instantanea(): () => void {
    const comandos = [...this.comandos];
    const registradas = new Map(this.registradas);
    return () => {
      this.comandos = comandos;
      this.registradas = registradas;
    };
  }

  private correoDe(comando: EnviarNotificacionComando): string {
    if ('correo' in comando.destinatario) return comando.destinatario.correo;
    const correo = this.correosDePersona.get(comando.destinatario.personaId);
    if (!correo) throw new PersonaSinCorreoError();
    return correo;
  }
}

function sinTenant(registrada: NotificacionRegistrada & { tenantId: string }): NotificacionRegistrada {
  const { mensajeId, estado, repetida, destinoHash } = registrada;
  return { mensajeId, estado, repetida, destinoHash };
}

/** fe.entrega por tenant, única por mensaje. */
export class EntregasMemoria implements RepositorioEntregas, Transaccional {
  filas: (Entrega & { tenantId: string })[] = [];
  constructor(private readonly contexto: TenantContext) {}

  async registrar(entrega: Entrega): Promise<Entrega> {
    const tenantId = this.contexto.current().tenantId;
    const existente = this.filas.find((fila) => fila.tenantId === tenantId && fila.mensajeId === entrega.mensajeId);
    if (existente) return existente;
    this.filas.push({ ...entrega, tenantId });
    return entrega;
  }

  instantanea(): () => void {
    const antes = [...this.filas];
    return () => (this.filas = antes);
  }
}

/** Siempre el mismo PDF A4 ya guardado en ARC. */
export class RepresentacionFalsa {
  readonly pedidos: { comprobanteId: string; formato: string }[] = [];

  asegurarArchivo(comprobanteId: string, formato: 'A4' | 'TICKET80'): Promise<string> {
    this.pedidos.push({ comprobanteId, formato });
    return Promise.resolve(PDF_A4);
  }
}

/**
 * La factura F001-00000100 del tenant A, aceptada con el XML en ARC y con `adquirente`, más EntregarComprobante sobre
 * dobles. `cambiarComprobante` reemplaza la fila como la deja el 52.
 */
export function crearDoblesEntrega(adquirente: Adquirente = ADQUIRENTE_ANDINA) {
  const contexto = new ContextoFijo({ tenantId: TENANT_A, actorId: USUARIO });
  const unidadDeTrabajo = new UnidadDeTrabajoMemoria();
  const comprobantes = new ComprobantesMemoria(contexto);
  const notificaciones = new NotificacionesMemoria(contexto);
  const entregas = new EntregasMemoria(contexto);
  const auditoria = new AuditoriaMemoria();
  const representacion = new RepresentacionFalsa();
  const informes: { mensaje: string; datos: Record<string, unknown> }[] = [];
  const avisos: { mensaje: string; datos: Record<string, unknown> }[] = [];
  unidadDeTrabajo.participar(notificaciones, entregas, auditoria);
  const caso = new EntregarComprobante({
    unidadDeTrabajo,
    contexto,
    reloj: new RelojFijo(),
    ids: new IdsEnOrden(),
    comprobantes,
    empresas: new EmpresasMemoria(contexto),
    representacion,
    notificaciones,
    entregas,
    auditoria,
    informar: (mensaje, datos) => informes.push({ mensaje, datos }),
    avisar: (mensaje, datos) => avisos.push({ mensaje, datos }),
  });
  const base = comprobante({ tenantId: TENANT_A, empresaId: EMPRESA, adquirente, lineas: [linea('1', '100')] }, 100);
  const cambiarComprobante = (estado: EstadoComprobante, cambios: { xmlArchivoId?: string | null; adquirente?: Adquirente } = {}) => {
    const xmlArchivoId = cambios.xmlArchivoId === undefined ? XML_FIRMADO : cambios.xmlArchivoId;
    const respuesta =
      estado === 'PENDIENTE_ENVIO'
        ? null
        : { resultado: 'ACEPTADO' as const, codigo: '0', descripcion: null, observaciones: [], hash: 'hash', xmlArchivoId, cdrArchivoId: null, respondidoEn: new Date() };
    comprobantes.filas = [Comprobante.reconstituir({ ...base.datos, estado, respuesta, adquirente: cambios.adquirente ?? base.datos.adquirente })];
  };
  cambiarComprobante('ACEPTADO');
  return { caso, contexto, comprobantes, comprobanteId: base.id, notificaciones, entregas, auditoria, representacion, informes, avisos, cambiarComprobante, ruc: RUC_EMPRESA };
}
