/** Qué falla en el contenido de un bloque: el campo como ruta JSON (`/imagen/alt`) y el motivo. */
export interface ProblemaContenido {
  campo: string;
  mensaje: string;
}

/** Valida el contenido de un bloque contra el JSON Schema de su tipo. */
export interface ValidadorContenido {
  validar(esquema: object, contenido: unknown): ProblemaContenido | null;
}
