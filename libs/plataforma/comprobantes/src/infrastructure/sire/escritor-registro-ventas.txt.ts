import { once } from 'node:events';
import type { CabeceraRegistro, EscritorRegistroVentas } from '../../application/ports/escritor-registro-ventas.js';
import { armarLineaRvie, FIN_DE_LINEA_RVIE, type ContextoLineaRvie } from '../../domain/registro-ventas/estructura-rvie.js';
import type { FilaRegistroVentas } from '../../domain/registro-ventas/fila-registro-ventas.js';

const CODIFICACION = 'utf8';

/**
 * TXT de reemplazo de la propuesta RVIE (spec 119): una línea por comprobante terminada en CRLF, en UTF-8. Sin
 * operaciones queda vacío (R.S. 138-2023/SUNAT). Cada lote se escribe en un solo bloque y respeta la contrapresión
 * del destino.
 */
export class EscritorRegistroVentasTxt implements EscritorRegistroVentas {
  private contexto: ContextoLineaRvie | null = null;

  constructor(private readonly destino: NodeJS.WritableStream) {}

  abrir({ generador, periodo }: CabeceraRegistro): void {
    this.contexto = { generador, periodo };
  }

  async escribir(filas: readonly FilaRegistroVentas[]): Promise<void> {
    const contexto = this.contextoAbierto();
    const bloque = filas.map((fila) => armarLineaRvie(fila, contexto) + FIN_DE_LINEA_RVIE).join('');
    if (bloque === '' || this.destino.write(bloque, CODIFICACION)) return;
    await once(this.destino, 'drain');
  }

  terminar(): Promise<void> {
    this.contextoAbierto();
    return new Promise((resolver) => this.destino.end(resolver));
  }

  private contextoAbierto(): ContextoLineaRvie {
    if (!this.contexto) throw new Error('EscritorRegistroVentasTxt: abrir() antes de escribir');
    return this.contexto;
  }
}
