import type { EsquemaBloque, RegistroTiposBloque } from '../domain/bloques/tipo-bloque.js';

/** Lo que el editor (84b) necesita para armar el formulario de un bloque. */
export interface ResumenTipoBloque {
  codigo: string;
  nombre: string;
  dinamico: boolean;
  esquema: EsquemaBloque;
}

export class ListarTiposBloque {
  constructor(private readonly dependencias: { tiposBloque: RegistroTiposBloque }) {}

  ejecutar(): ResumenTipoBloque[] {
    return this.dependencias.tiposBloque.todos().map(({ codigo, nombre, dinamico, esquema }) => ({ codigo, nombre, dinamico, esquema }));
  }
}
