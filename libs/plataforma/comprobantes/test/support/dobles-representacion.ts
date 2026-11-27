import { randomUUID } from 'node:crypto';
import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { ArchivosRepresentacion, UrlFirmada } from '../../src/application/ports/archivos-representacion.js';
import type { GeneradorRepresentacion } from '../../src/application/ports/generador-representacion.js';
import type { RepositorioRepresentaciones, RepresentacionGuardada } from '../../src/application/ports/repositorio-representaciones.js';
import type { FormatoRepresentacion } from '../../src/domain/representacion/formato-representacion.js';
import type { RepresentacionImpresa } from '../../src/domain/representacion/representacion-impresa.js';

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
