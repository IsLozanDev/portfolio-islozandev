import { randomUUID } from 'node:crypto';
import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { ArchivosRepresentacion, UrlFirmada } from '../../src/application/ports/archivos-representacion.js';
import type { EmpresaEmisora } from '../../src/application/ports/empresa-emisora.port.js';
import type { GeneradorRepresentacion } from '../../src/application/ports/generador-representacion.js';
import type { RepositorioRepresentaciones, RepresentacionGuardada } from '../../src/application/ports/repositorio-representaciones.js';
import type { FormatoRepresentacion } from '../../src/domain/representacion/formato-representacion.js';
import type { RepresentacionImpresa } from '../../src/domain/representacion/representacion-impresa.js';
import { ObtenerRepresentacion } from '../../src/application/representacion/obtener-representacion.js';
import { Comprobante } from '../../src/domain/comprobante/comprobante.js';
import type { EstadoComprobante } from '../../src/domain/comprobante/tipo-comprobante.js';
import { comprobante, linea } from './comprobante-de-prueba.js';
import { ComprobantesMemoria, emisorEn } from './dobles-emision.js';
import { ContextoFijo, EMPRESA, TENANT_A, UnidadDeTrabajoMemoria } from './dobles.js';

export const VIGENCIA_URL_MS = 900_000;

/** Cuenta cuántas veces genera y devuelve un «PDF» con la cadena del QR y la marca de agua, para leerlos. */
export class GeneradorEspia implements GeneradorRepresentacion {
  readonly generadas: { representacion: RepresentacionImpresa; formato: FormatoRepresentacion }[] = [];

  generar(representacion: RepresentacionImpresa, formato: FormatoRepresentacion): Promise<Uint8Array> {
    this.generadas.push({ representacion, formato });
    return Promise.resolve(new TextEncoder().encode(`%PDF ${formato} ${representacion.cadenaQr} ${representacion.marcaAgua ?? ''}`));
  }

  get ultima(): RepresentacionImpresa | undefined {
    return this.generadas.at(-1)?.representacion;
  }
}

/** fe.representacion por tenant. */
export class RepresentacionesMemoria implements RepositorioRepresentaciones {
  readonly filas: (RepresentacionGuardada & { tenantId: string; version: number })[] = [];
  constructor(private readonly contexto: TenantContext) {}

  obtener(comprobanteId: string, formato: FormatoRepresentacion): Promise<RepresentacionGuardada | null> {
    const fila = this.buscar(comprobanteId, formato);
    return Promise.resolve(fila ? { comprobanteId: fila.comprobanteId, formato: fila.formato, huella: fila.huella, archivoId: fila.archivoId } : null);
  }

  guardar(representacion: RepresentacionGuardada): Promise<void> {
    const fila = this.buscar(representacion.comprobanteId, representacion.formato);
    if (fila) Object.assign(fila, { huella: representacion.huella, archivoId: representacion.archivoId, version: fila.version + 1 });
    else this.filas.push({ ...representacion, tenantId: this.contexto.current().tenantId, version: 1 });
    return Promise.resolve();
  }

  private buscar(comprobanteId: string, formato: FormatoRepresentacion) {
    const tenantId = this.contexto.current().tenantId;
    return this.filas.find((fila) => fila.tenantId === tenantId && fila.comprobanteId === comprobanteId && fila.formato === formato);
  }
}

/** TR-ARC en memoria: los PDF guardados y los archivos sembrados (el logo); leer uno que no existe falla. */
export class ArchivosRepresentacionMemoria implements ArchivosRepresentacion {
  readonly guardados: { archivoId: string; comprobanteId: string; nombre: string }[] = [];
  readonly objetos = new Map<string, Uint8Array>();
  lecturas = 0;

  /** Ids uuid, como los de arc.archivo: fe.representacion.archivo_id es uuid. */
  guardarPdf(comprobanteId: string, nombre: string, pdf: Uint8Array): Promise<string> {
    const archivoId = randomUUID();
    this.objetos.set(archivoId, pdf);
    this.guardados.push({ archivoId, comprobanteId, nombre });
    return Promise.resolve(archivoId);
  }

  leer(archivoId: string): Promise<Uint8Array> {
    this.lecturas += 1;
    const objeto = this.objetos.get(archivoId);
    if (!objeto) return Promise.reject(new TypeError(`no existe ${archivoId}`));
    return Promise.resolve(objeto);
  }

  urlDescarga(archivoId: string): Promise<UrlFirmada> {
    return Promise.resolve({ url: `https://storage.invalid/${archivoId}?token=firmado`, expiraEn: new Date(Date.now() + VIGENCIA_URL_MS) });
  }
}

export const ADQUIRENTE_REPRESENTACION = { tipoDocumento: 'DNI', numero: '45781236', nombre: 'JUANA QUISPE', correo: null, personaId: null };

export function empresaImpresa(cambios: Partial<EmpresaEmisora> = {}): EmpresaEmisora {
  return {
    id: EMPRESA,
    ruc: '20601234561',
    activa: true,
    razonSocial: 'RESTAURANTE EL SAZON SAC',
    nombreComercial: 'EL SAZON',
    domicilioFiscal: 'AV. LARCO 123',
    ubigeo: '150122',
    logoArchivoId: null,
    telefono: null,
    correo: null,
    sitioWeb: null,
    ...cambios,
  };
}

/**
 * La boleta B002-00000125 (S/ 118,00, a DNI) del tenant A en PENDIENTE_ENVIO, con ObtenerRepresentacion sobre dobles.
 * Con `generadorReal` (las pruebas HTTP) el espía queda sin usar.
 */
export function crearDoblesRepresentacion(datosEmpresa: EmpresaEmisora = empresaImpresa(), generadorReal?: GeneradorRepresentacion) {
  const generador = new GeneradorEspia();
  const contexto = new ContextoFijo({ tenantId: TENANT_A });
  const emisor = emisorEn('VERIFICADO');
  const comprobantes = new ComprobantesMemoria(contexto);
  const representaciones = new RepresentacionesMemoria(contexto);
  const archivos = new ArchivosRepresentacionMemoria();
  const avisos: { mensaje: string; datos: Record<string, unknown> }[] = [];
  const caso = new ObtenerRepresentacion({
    unidadDeTrabajo: new UnidadDeTrabajoMemoria(),
    comprobantes,
    emisores: { porId: (id) => Promise.resolve(id === emisor.id ? emisor : null) },
    empresas: { obtener: () => Promise.resolve(datosEmpresa) },
    catalogos: { codigoSunatTipoDocumento: (codigo) => Promise.resolve(codigo === 'DNI' ? '1' : null) },
    representaciones,
    archivos,
    generador: generadorReal ?? generador,
    avisar: (mensaje, datos) => avisos.push({ mensaje, datos }),
  });
  const boleta = comprobante(
    { tenantId: TENANT_A, empresaId: EMPRESA, emisorId: emisor.id, tipo: 'BOLETA', serie: 'B002', adquirente: ADQUIRENTE_REPRESENTACION, lineas: [linea('1', '100')] },
    125,
  );
  comprobantes.filas.push(boleta);
  /** Lo que deja el 52 (o la baja del 55) en la fila, sin pasar por las transiciones del agregado. */
  const cambiarEstado = (estado: EstadoComprobante, hash: string | null = null) => {
    const respuesta =
      hash === null
        ? null
        : { resultado: 'ACEPTADO' as const, codigo: '0', descripcion: null, observaciones: [], hash, xmlArchivoId: null, cdrArchivoId: null, respondidoEn: new Date() };
    comprobantes.filas = [Comprobante.reconstituir({ ...boleta.datos, estado, respuesta })];
  };
  return { caso, contexto, boleta, representaciones, archivos, generador, avisos, cambiarEstado };
}
