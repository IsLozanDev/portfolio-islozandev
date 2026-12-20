import type { Bloque } from '../domain/bloques/bloque.js';
import { BloqueInvalidoError } from '../domain/errores.js';
import type { DependenciasCms } from './dependencias-cms.js';

const CAMPO_IMAGEN = 'contenido (imagen)';

/**
 * Cada imagen de los bloques debe ser `CMS_IMAGEN`, estar `DISPONIBLE`, ser del tenant y estar asociada a esta página.
 * Si no → `BloqueInvalidoError` con el índice del primer bloque que la usa. Cada archivo se consulta una vez.
 */
export async function exigirImagenesDeLaPagina(
  dependencias: Pick<DependenciasCms, 'archivosPagina' | 'tiposBloque'>,
  paginaId: string,
  bloques: readonly Bloque[],
): Promise<void> {
  const revisados = new Set<string>();
  for (const [indice, bloque] of bloques.entries()) {
    const archivoIds = dependencias.tiposBloque.porCodigo(bloque.tipo)?.archivosDe(bloque.contenido) ?? [];
    for (const archivoId of archivoIds) {
      if (revisados.has(archivoId)) continue;
      revisados.add(archivoId);
      const motivo = await dependencias.archivosPagina.motivoInvalido(archivoId, paginaId);
      if (motivo) throw new BloqueInvalidoError(indice, CAMPO_IMAGEN, `la imagen ${archivoId} no se puede usar (${motivo})`);
    }
  }
}
