import type { BovedaSecretos } from '@vitrina/plataforma/secretos';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import { documentoDesdeComprobante } from '../domain/comprobante/documento-desde-comprobante.js';
import type { DocumentoElectronico } from '../domain/documento-electronico.js';
import type { Emisor } from '../domain/emisor.js';
import { MOTIVOS_NO_ENVIO, type MotivoNoEnvio } from '../domain/envio/motivos-no-envio.js';
import {
  DatosEmisorIncompletosError,
  EmisorNoHabilitadoError,
  ProveedorFeInvalidoError,
  UrlProveedorNoPermitidaError,
} from '../domain/errores.js';
import { PROVEEDORES_CON_ADAPTADOR } from '../domain/proveedores-fe.js';
import { credencialesDelEmisor } from './credenciales-emisor.js';
import { urlDelProveedor } from './dependencias-fe.js';
import type { EmpresaEmisoraPort } from './ports/empresa-emisora.port.js';
import type { ProveedorFe, ProveedoresFe } from './ports/proveedores-fe.js';
import type { ConsultaCdr, CredencialesPse, PseOsePort, ResolutorPse } from './ports/pse-ose.port.js';
import type { CatalogosSunat, SucursalesEmisoras } from './ports/reglas-emision.js';
import type { RepositorioEmisores } from './ports/repositorio-emisores.js';

/** Los que envían comprobantes reales en el spec 52. Nubefact queda como alterno, sin mapeo completo. */
export const PROVEEDORES_CON_ENVIO: readonly string[] = [PROVEEDORES_CON_ADAPTADOR.sunat, PROVEEDORES_CON_ADAPTADOR.simulado];

export interface DependenciasPreparacionEnvio {
  emisores: RepositorioEmisores;
  empresas: EmpresaEmisoraPort;
  sucursales: Pick<SucursalesEmisoras, 'codigoEstablecimiento'>;
  catalogos: Pick<CatalogosSunat, 'codigoSunatTipoDocumento'>;
  proveedores: ProveedoresFe;
  boveda: Pick<BovedaSecretos, 'leer'>;
  resolutor: ResolutorPse;
}

export interface EnvioPreparado {
  comprobante: Comprobante;
  proveedor: string;
  adaptador: PseOsePort;
  credenciales: CredencialesPse;
  documento: DocumentoElectronico;
}

export interface EnvioImpedido {
  comprobante: Comprobante;
  proveedor: string;
  motivo: MotivoNoEnvio;
}

export type PreparacionEnvio = { envio: EnvioPreparado } | { impedido: EnvioImpedido };

/** Spec 55: la conexión del emisor y el documento de cada comprobante de un resumen o una baja, por id. */
export interface EnvioVariosPreparado {
  proveedor: string;
  adaptador: PseOsePort;
  credenciales: CredencialesPse;
  documentos: ReadonlyMap<string, DocumentoElectronico>;
}

export type PreparacionEnvioVarios = { envio: EnvioVariosPreparado } | { impedido: { proveedor: string; motivo: MotivoNoEnvio } };

interface ConexionEmisor {
  adaptador: PseOsePort;
  proveedor: ProveedorFe;
  url: string | null;
  secretoCredencialId: string;
}

/** Interno: la configuración impide hablar con el proveedor; se anota con el motivo y no se reintenta. */
class EnvioImposibleError extends Error {
  constructor(readonly motivo: MotivoNoEnvio) {
    super(`No se puede enviar: ${motivo}`);
  }
}

/**
 * El adaptador, las credenciales (de la bóveda, solo en el worker) y el documento de un comprobante, para enviarlo
 * (spec 52) o consultar su CDR (spec 56b). Con la configuración incompleta devuelve el motivo, sin lanzar.
 */
export class PrepararEnvio {
  constructor(private readonly dependencias: DependenciasPreparacionEnvio) {}

  async preparar(comprobante: Comprobante): Promise<PreparacionEnvio> {
    const emisor = await this.emisorDe(comprobante.datos.emisorId);
    try {
      return { envio: await this.armarEnvio(comprobante, emisor) };
    } catch (error) {
      if (error instanceof EnvioImposibleError) return { impedido: { comprobante, proveedor: emisor.proveedor, motivo: error.motivo } };
      throw error;
    }
  }

  /** Spec 55: los comprobantes de un resumen o una baja, todos del mismo emisor. */
  async prepararVarios(emisorId: string, comprobantes: readonly Comprobante[]): Promise<PreparacionEnvioVarios> {
    const emisor = await this.emisorDe(emisorId);
    try {
      return { envio: await this.armarEnvioVarios(comprobantes, emisor) };
    } catch (error) {
      if (error instanceof EnvioImposibleError) return { impedido: { proveedor: emisor.proveedor, motivo: error.motivo } };
      throw error;
    }
  }

  private async emisorDe(emisorId: string): Promise<Emisor> {
    const emisor = await this.dependencias.emisores.porId(emisorId);
    if (!emisor) throw new Error('El comprobante no tiene emisor: la FK fe.comprobante.emisor_id lo impide');
    return emisor;
  }

  private async armarEnvio(comprobante: Comprobante, emisor: Emisor): Promise<EnvioPreparado> {
    const conexion = await this.conexionDe(emisor);
    const documento = await this.documentoDe(comprobante);
    const credenciales = await this.credencialesDe(emisor, conexion);
    return { comprobante, proveedor: conexion.proveedor.codigo, adaptador: conexion.adaptador, credenciales, documento };
  }

  private async armarEnvioVarios(comprobantes: readonly Comprobante[], emisor: Emisor): Promise<EnvioVariosPreparado> {
    const conexion = await this.conexionDe(emisor);
    const documentos = new Map<string, DocumentoElectronico>();
    for (const comprobante of comprobantes) documentos.set(comprobante.id, await this.documentoDe(comprobante));
    const credenciales = await this.credencialesDe(emisor, conexion);
    return { proveedor: conexion.proveedor.codigo, adaptador: conexion.adaptador, credenciales, documentos };
  }

  private async conexionDe(emisor: Emisor): Promise<ConexionEmisor> {
    exigirEmisorHabilitado(emisor);
    const secretoCredencialId = emisor.secretoCredencialId;
    if (secretoCredencialId === null) throw new EnvioImposibleError(MOTIVOS_NO_ENVIO.datosIncompletos);
    const { adaptador, proveedor } = await this.proveedorConEnvio(emisor.proveedor);
    const url = conMotivo(() => urlDelProveedor(emisor.urlProveedor, proveedor), UrlProveedorNoPermitidaError, MOTIVOS_NO_ENVIO.urlNoPermitida);
    return { adaptador, proveedor, url, secretoCredencialId };
  }

  private credencialesDe(emisor: Emisor, { secretoCredencialId, url, proveedor }: ConexionEmisor): Promise<CredencialesPse> {
    return credencialesDelEmisor(emisor, secretoCredencialId, url, proveedor, this.dependencias.boveda);
  }

  /** SIN_ADAPTADOR: un proveedor sin envío real (Nubefact), fuera del catálogo o el simulador donde no se permite. */
  private async proveedorConEnvio(codigo: string) {
    if (!PROVEEDORES_CON_ENVIO.includes(codigo)) throw new EnvioImposibleError(MOTIVOS_NO_ENVIO.sinAdaptador);
    try {
      return { adaptador: this.dependencias.resolutor.para(codigo), proveedor: await this.dependencias.proveedores.obtener(codigo) };
    } catch (error) {
      if (error instanceof ProveedorFeInvalidoError) throw new EnvioImposibleError(MOTIVOS_NO_ENVIO.sinAdaptador);
      throw error;
    }
  }

  /** El anexo es el de la sucursal del comprobante: el establecimiento que vende. */
  private async documentoDe(comprobante: Comprobante): Promise<DocumentoElectronico> {
    const { empresaId, sucursalId, adquirente } = comprobante.datos;
    const { empresas, sucursales, catalogos } = this.dependencias;
    const empresa = await empresas.obtener(empresaId);
    const establecimiento = await sucursales.codigoEstablecimiento(sucursalId);
    const tipoDocumento = await catalogos.codigoSunatTipoDocumento(adquirente.tipoDocumento);
    if (tipoDocumento === null) throw new EnvioImposibleError(MOTIVOS_NO_ENVIO.datosIncompletos);
    return conMotivo(
      () => documentoDesdeComprobante(comprobante, empresa, establecimiento, tipoDocumento),
      DatosEmisorIncompletosError,
      MOTIVOS_NO_ENVIO.datosIncompletos,
    );
  }
}

/** Spec 56b: el comprobante por el que se pregunta, con el RUC del emisor y el código SUNAT del tipo. */
export function consultaCdrDe({ emisor, tipo, serie, numero }: DocumentoElectronico): ConsultaCdr {
  return { ruc: emisor.ruc, tipo, serie, numero };
}

function exigirEmisorHabilitado(emisor: Emisor): void {
  conMotivo(() => emisor.exigirHabilitadoParaEmitir(), EmisorNoHabilitadoError, MOTIVOS_NO_ENVIO.emisorNoHabilitado);
}

/** Traduce un error de dominio conocido al motivo de NO_ENVIADO. */
function conMotivo<Valor>(calcular: () => Valor, tipoError: new (...argumentos: never[]) => Error, motivo: MotivoNoEnvio): Valor {
  try {
    return calcular();
  } catch (error) {
    if (error instanceof tipoError) throw new EnvioImposibleError(motivo);
    throw error;
  }
}
