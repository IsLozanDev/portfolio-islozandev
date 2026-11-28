import type { ArchivoSistemaPort } from '@vitrina/plataforma/archivos';
import type { LectorAdjuntos } from '../../application/ports/lector-adjuntos.js';

/** Sobre `ARCHIVO_SISTEMA_PORT` de TR-ARC, con el tenant del contexto. */
export class LectorAdjuntosArc implements LectorAdjuntos {
  constructor(private readonly archivos: Pick<ArchivoSistemaPort, 'leer'>) {}

  leer(archivoId: string): Promise<Uint8Array> {
    return this.archivos.leer(archivoId);
  }
}
