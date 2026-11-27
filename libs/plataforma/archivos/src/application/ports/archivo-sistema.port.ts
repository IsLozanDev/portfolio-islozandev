export const ARCHIVO_SISTEMA_PORT = Symbol('ArchivoSistemaPort');

export interface GuardarArchivoComando {
  categoria: string;
  nombreOriginal: string;
  mime: string;
  bytes: Uint8Array;
  entidadTipo: string;
  entidadId: string;
}

export interface ArchivoGuardado {
  archivoId: string;
  hashSha256: string;
  bytes: number;
}

/**
 * Archivos que el servidor sube y lee, del tenant del contexto (spec 52 y 53): bytes que genera la plataforma o que
 * devuelve un tercero de confianza, como el XML firmado y el CDR de FE. Sin antivirus ni actor; nacen `DISPONIBLE`.
 */
export interface ArchivoSistemaPort {
  guardar(comando: GuardarArchivoComando): Promise<ArchivoGuardado>;
  /**
   * Bytes de la versión vigente de un archivo `DISPONIBLE` del tenant del contexto, de cualquier origen (spec 53: el
   * logo de la empresa y el PDF guardado). `ArchivoNoEncontradoError` si no existe, es de otro tenant o no está
   * disponible.
   */
  leer(archivoId: string): Promise<Uint8Array>;
}
