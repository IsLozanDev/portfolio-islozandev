import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import { ArchivoNoEncontradoError } from '../domain/errores.js';
import type { AlmacenArchivos } from './ports/almacen-archivos.js';
import type { ArchivoSistemaPort } from './ports/archivo-sistema.port.js';
import type { RepositorioArchivos } from './ports/repositorio-archivos.js';

export interface DependenciasLecturaSistema {
  unidadDeTrabajo: UnitOfWork;
  archivos: RepositorioArchivos;
  almacen: AlmacenArchivos;
}

const ESTADO_LEIBLE = 'DISPONIBLE';

/**
 * Lectura desde el servidor (spec 53): la versión vigente de un archivo `DISPONIBLE` del tenant del contexto. La
 * consulta va en una transacción corta (RLS); la descarga de Storage, fuera de ella.
 */
export class LeerArchivoSistema implements Pick<ArchivoSistemaPort, 'leer'> {
  constructor(private readonly dependencias: DependenciasLecturaSistema) {}

  async leer(archivoId: string): Promise<Uint8Array> {
    const ruta = await this.dependencias.unidadDeTrabajo.run(() => this.rutaVigente(archivoId));
    const contenido = await this.dependencias.almacen.leer(ruta);
    if (contenido === null) throw new ArchivoNoEncontradoError();
    return contenido;
  }

  private async rutaVigente(archivoId: string): Promise<string> {
    const archivo = await this.dependencias.archivos.obtener(archivoId);
    if (archivo?.estado !== ESTADO_LEIBLE || archivo.versionVigente === null) throw new ArchivoNoEncontradoError();
    const vigente = archivo.versionNumero(archivo.versionVigente);
    if (!vigente) throw new ArchivoNoEncontradoError();
    return vigente.rutaStorage;
  }
}
