import { ConflictError } from '@vitrina/plataforma/kernel';
import type { DependenciasEnvio } from '../../src/application/enviar-comprobante.js';
import type { ArchivoEnvioAsincrono, ArchivosCpe } from '../../src/application/ports/archivos-cpe.js';
import type { UrlFirmada } from '../../src/application/ports/archivos-representacion.js';
import type {
  ConsultaCdr,
  ConsultaTicket,
  CredencialesPse,
  DocumentoBaja,
  DocumentoResumen,
  PseOsePort,
} from '../../src/application/ports/pse-ose.port.js';
import type { RepositorioEnvios } from '../../src/application/ports/repositorio-envios.js';
import type { ReintentoDebido, RepositorioReintentos } from '../../src/application/ports/repositorio-reintentos.js';
import { inicioAlerta, PLAZO_ENVIO_DIAS_POR_DEFECTO } from '../../src/domain/reintento/plazo-envio.js';
import { ReintentoEnvio, type ReintentoEnvioProps } from '../../src/domain/reintento/reintento-envio.js';
import type { DocumentoElectronico } from '../../src/domain/documento-electronico.js';
import { Emisor } from '../../src/domain/emisor.js';
import type { EstadoEmisor } from '../../src/domain/estado-emisor.js';
import type { IntentoEnvio } from '../../src/domain/envio/intento-envio.js';
import type { RespuestaEnvioAsincrono, RespuestaPse } from '../../src/domain/respuesta-pse.js';
import { ResolutorPseMapa } from '../../src/infrastructure/pse/resolutor-pse.js';
import { PseSimulador } from '../../src/infrastructure/pse/simulador/pse.simulador.js';
import { EMPRESA, NUBEFACT, SIMULADO, TENANT_A, URL_SIMULADOR, type Dobles } from './dobles.js';
import { crearDoblesEmision, emisorEn, SUCURSAL, SucursalesMemoria, type DoblesEmision } from './dobles-emision.js';

const VIGENCIA_URL_MS = 900_000;

/** El token con el que el simulador acepta. */
export const TOKEN_ACEPTA = 'token-del-simulador';
/** Anexo SUNAT de la sucursal del comprobante, distinto del de la principal (0001). */
export const ANEXO_SUCURSAL = '0003';
const DOMICILIO_FISCAL = 'AV. LARCO 123, MIRAFLORES';
const UBIGEO = '150122';

/** fe.envio en memoria, con el UNIQUE (comprobante_id, intento). */
export class EnviosMemoria implements RepositorioEnvios {
  filas: IntentoEnvio[] = [];

  siguienteIntento(comprobanteId: string): Promise<number> {
    const intentos = this.filas.filter((fila) => fila.comprobanteId === comprobanteId).map((fila) => fila.intento);
    return Promise.resolve(Math.max(0, ...intentos) + 1);
  }

  registrar(intento: IntentoEnvio): Promise<void> {
    if (this.filas.some((fila) => fila.comprobanteId === intento.comprobanteId && fila.intento === intento.intento)) {
      return Promise.reject(new Error('uq_envio_intento'));
    }
    this.filas.push({ ...intento });
    return Promise.resolve();
  }

  instantanea(): () => void {
    const antes = [...this.filas];
    return () => (this.filas = antes);
  }

  de(comprobanteId: string): IntentoEnvio[] {
    return this.filas.filter((fila) => fila.comprobanteId === comprobanteId);
  }
}

/** fe.reintento_envio en memoria, con el bloqueo optimista y las funciones entre tenants. */
export class ReintentosMemoria implements RepositorioReintentos {
  filas = new Map<string, ReintentoEnvioProps>();

  constructor(private readonly contexto: { current(): { tenantId: string } }) {}

  porComprobante(comprobanteId: string): Promise<ReintentoEnvio | null> {
    const fila = this.filas.get(comprobanteId);
    const delTenant = fila && fila.tenantId === this.contexto.current().tenantId;
    return Promise.resolve(delTenant ? ReintentoEnvio.reconstituir({ ...fila }) : null);
  }

  guardar(reintento: ReintentoEnvio, versionLeida: number | null): Promise<void> {
    const actual = this.filas.get(reintento.datos.comprobanteId);
    const coincide = versionLeida === null ? actual === undefined : actual?.version === versionLeida;
    if (!coincide) return Promise.reject(new ConflictError('reintento cambiado'));
    this.filas.set(reintento.datos.comprobanteId, { ...reintento.datos });
    return Promise.resolve();
  }

  debidos(ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    return this.leer((fila) => fila.proximoIntentoEn <= ahora, (fila) => fila.proximoIntentoEn, limite);
  }

  porAlertar(ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    return this.leer((fila) => fila.alertadoEn === null && inicioAlerta(fila.venceEnvioEn) <= ahora, (fila) => fila.venceEnvioEn, limite);
  }

  instantanea(): () => void {
    const antes = new Map([...this.filas].map(([id, fila]) => [id, { ...fila }]));
    return () => (this.filas = antes);
  }

  de(comprobanteId: string): ReintentoEnvioProps | undefined {
    return this.filas.get(comprobanteId);
  }

  private leer(cumple: (fila: ReintentoEnvioProps) => boolean, orden: (fila: ReintentoEnvioProps) => Date, limite: number): Promise<ReintentoDebido[]> {
    const filas = [...this.filas.values()]
      .filter((fila) => fila.estado === 'PENDIENTE' && cumple(fila))
      .sort((una, otra) => orden(una).getTime() - orden(otra).getTime())
      .slice(0, limite);
    return Promise.resolve(filas.map(({ comprobanteId, tenantId, intentos }) => ({ comprobanteId, tenantId, intentos })));
  }
}

/** `plat.fe.plazo_envio_dias` por empresa; sin valor, el del manifiesto. */
export class PlazoEnvioMemoria {
  readonly porEmpresa = new Map<string, number>();
  readonly consultas: string[] = [];

  dias(empresaId: string): Promise<number> {
    this.consultas.push(empresaId);
    return Promise.resolve(this.porEmpresa.get(empresaId) ?? PLAZO_ENVIO_DIAS_POR_DEFECTO);
  }
}

interface ArchivoGuardadoEnMemoria {
  archivoId: string;
  comprobanteId: string;
  tipo: 'XML' | 'CDR';
  bytes: Uint8Array;
}

/** ARC en memoria; con `caido` devuelve null, como el adaptador tras agotar sus reintentos. */
export class ArchivosCpeMemoria implements ArchivosCpe {
  guardados: ArchivoGuardadoEnMemoria[] = [];
  caido = false;

  guardarXml(comprobanteId: string, _documento: DocumentoElectronico, xml: Uint8Array): Promise<string | null> {
    return this.guardar(comprobanteId, 'XML', xml);
  }

  guardarCdr(comprobanteId: string, _documento: DocumentoElectronico, cdr: Uint8Array): Promise<string | null> {
    return this.guardar(comprobanteId, 'CDR', cdr);
  }

  /** Spec 55: el id del RC o el RA queda en `comprobanteId`. */
  guardarXmlAsincrono({ id }: ArchivoEnvioAsincrono, xml: Uint8Array): Promise<string | null> {
    return this.guardar(id, 'XML', xml);
  }

  guardarCdrAsincrono({ id }: ArchivoEnvioAsincrono, cdr: Uint8Array): Promise<string | null> {
    return this.guardar(id, 'CDR', cdr);
  }

  /** Spec 57: una URL que lleva el id del archivo y vence a los 900 s del reloj del sistema. */
  urlDescarga(archivoId: string): Promise<UrlFirmada> {
    return Promise.resolve({ url: `https://storage.invalid/${archivoId}?token=firmado`, expiraEn: new Date(Date.now() + VIGENCIA_URL_MS) });
  }

  private guardar(comprobanteId: string, tipo: 'XML' | 'CDR', bytes: Uint8Array): Promise<string | null> {
    if (this.caido) return Promise.resolve(null);
    const archivoId = `0193f3a0-0000-7000-8000-${String(this.guardados.length + 1).padStart(12, '0')}`;
    this.guardados.push({ archivoId, comprobanteId, tipo, bytes });
    return Promise.resolve(archivoId);
  }
}

/** El simulador real, registrando cada documento que recibe y cada consulta del CDR (spec 56b). */
export class PseEspia implements PseOsePort {
  readonly documentos: DocumentoElectronico[] = [];
  readonly consultas: ConsultaCdr[] = [];
  /** Si se fija, la consulta responde esto en vez del simulador. */
  respuestaConsulta: RespuestaPse | null = null;
  private readonly simulador = new PseSimulador();

  enviarComprobante(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse> {
    this.documentos.push(documento);
    return this.simulador.enviarComprobante(credenciales, documento);
  }

  consultarCdr(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse> {
    this.consultas.push(consulta);
    return this.respuestaConsulta ? Promise.resolve(this.respuestaConsulta) : this.simulador.consultarCdr(credenciales, consulta);
  }

  enviarResumen(credenciales: CredencialesPse, resumen: DocumentoResumen): Promise<RespuestaEnvioAsincrono> {
    return this.simulador.enviarResumen(credenciales, resumen);
  }

  enviarBaja(credenciales: CredencialesPse, baja: DocumentoBaja): Promise<RespuestaEnvioAsincrono> {
    return this.simulador.enviarBaja(credenciales, baja);
  }

  consultarTicket(credenciales: CredencialesPse, consulta: ConsultaTicket): Promise<RespuestaPse> {
    return this.simulador.consultarTicket(credenciales, consulta);
  }
}

export interface Registro {
  nivel: 'informar' | 'avisar' | 'alertar';
  mensaje: string;
  datos: Record<string, unknown>;
}

export interface DoblesEnvio extends DependenciasEnvio {
  emision: DoblesEmision;
  unidadDeTrabajo: Dobles['unidadDeTrabajo'];
  contexto: Dobles['contexto'];
  reloj: Dobles['reloj'];
  publicador: Dobles['publicador'];
  envios: EnviosMemoria;
  archivos: ArchivosCpeMemoria;
  reintentos: ReintentosMemoria;
  plazo: PlazoEnvioMemoria;
  pse: PseEspia;
  registros: Registro[];
  /** Deja al emisor con otro proveedor o estado; la credencial sigue en la bóveda. */
  configurarEmisor(cambios: { proveedor?: string; estado?: EstadoEmisor; token?: string }): Promise<void>;
}

/**
 * Sobre los dobles de la emisión: la empresa con domicilio y ubigeo, la sucursal con su anexo y el emisor
 * VERIFICADO con el simulador y su token en la bóveda.
 */
export async function crearDoblesEnvio(): Promise<DoblesEnvio> {
  const emision = crearDoblesEmision();
  const { base } = emision;
  const empresa = base.empresas.empresas.get(EMPRESA);
  if (empresa) base.empresas.empresas.set(EMPRESA, { ...empresa, domicilioFiscal: DOMICILIO_FISCAL, ubigeo: UBIGEO });
  const sucursales = new SucursalesMemoria(base.contexto);
  const sucursal = sucursales.sucursales.get(SUCURSAL);
  if (sucursal) sucursal.codigoEstablecimiento = ANEXO_SUCURSAL;
  const envios = new EnviosMemoria();
  const archivos = new ArchivosCpeMemoria();
  const pse = new PseEspia();
  const registros: Registro[] = [];
  const reintentos = new ReintentosMemoria(base.contexto);
  base.unidadDeTrabajo.participar(envios, reintentos);
  const secretoCredencialId = await base.boveda.guardar('fe.credencial', new TextEncoder().encode(TOKEN_ACEPTA));

  const configurarEmisor = async ({ proveedor = SIMULADO, estado = 'VERIFICADO', token }: { proveedor?: string; estado?: EstadoEmisor; token?: string }) => {
    if (token !== undefined) await base.boveda.rotar(secretoCredencialId, new TextEncoder().encode(token));
    const emisor = emisorEn(estado);
    const urlProveedor = proveedor === NUBEFACT ? 'https://api.nubefact.com/api/v1/ruta' : URL_SIMULADOR;
    base.emisores.filas = [
      Emisor.reconstituir({ ...emisor.datos, proveedor, secretoCredencialId, urlProveedor }),
      ...base.emisores.filas.filter((otro) => otro.datos.tenantId !== TENANT_A),
    ];
  };
  await configurarEmisor({});

  return {
    emision,
    unidadDeTrabajo: base.unidadDeTrabajo,
    contexto: base.contexto,
    reloj: base.reloj,
    ids: base.ids,
    publicador: base.publicador,
    comprobantes: emision.comprobantes,
    envios,
    emisores: base.emisores,
    empresas: base.empresas,
    sucursales,
    catalogos: emision.catalogos,
    proveedores: base.proveedores,
    boveda: base.boveda,
    resolutor: new ResolutorPseMapa({ [SIMULADO]: pse, [NUBEFACT]: pse }),
    archivos,
    reintentos,
    plazo: new PlazoEnvioMemoria(),
    informar: (mensaje, datos) => registros.push({ nivel: 'informar', mensaje, datos }),
    avisar: (mensaje, datos) => registros.push({ nivel: 'avisar', mensaje, datos }),
    alertar: (mensaje, datos) => registros.push({ nivel: 'alertar', mensaje, datos }),
    pse,
    registros,
    configurarEmisor,
  };
}
