/** Bytes de los adjuntos de un mensaje, del tenant del contexto (spec 59). Lo implementa TR-ARC. */
export interface LectorAdjuntos {
  /** Lanza si el archivo no existe, es de otro tenant o el almacenamiento falla: el envío lo reintenta. */
  leer(archivoId: string): Promise<Uint8Array>;
}
