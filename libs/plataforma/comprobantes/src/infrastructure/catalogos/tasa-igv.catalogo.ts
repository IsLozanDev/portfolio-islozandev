import type { CatalogoPort } from '@vitrina/plataforma/catalogos';
import type { Clock } from '@vitrina/plataforma/kernel';
import type { TasaIgv } from '../../application/ports/reglas-emision.js';
import { Decimal, ESCALA_TASA } from '../../domain/comprobante/dinero.js';
import { TasaIgvNoVigenteError } from '../../domain/errores.js';
import type { RegimenIgv } from '../../domain/regimen-igv.js';
import { fechaEnLima } from '../../domain/resumen/hora-resumen.js';

export const CATALOGO_TASA_IGV = 'TASA_IGV';
/** Texto decimal («0.18», «0.105»): sin coma flotante desde el catálogo. */
const ATRIBUTO_TASA = 'tasa';
const LONGITUD_ANIO = 4;

/**
 * Ítem del régimen vigente hoy (Lima) según CAT, que es la fecha de emisión. Una tasa que cambia de un año a otro va en
 * un ítem por año, `<régimen>_<año>`: el código es único en el catálogo. contrato_rest.tasa_igv busca igual.
 */
export class TasaIgvCatalogo implements TasaIgv {
  constructor(
    private readonly catalogo: Pick<CatalogoPort, 'validarItem'>,
    private readonly reloj: Clock,
  ) {}

  async vigente(regimen: RegimenIgv): Promise<Decimal> {
    const anio = fechaEnLima(this.reloj.now()).slice(0, LONGITUD_ANIO);
    const tasa = (await this.leerTasa(regimen)) ?? (await this.leerTasa(`${regimen}_${anio}`));
    if (tasa === null) throw new TasaIgvNoVigenteError(regimen);
    return Decimal.desdeTexto(tasa, ESCALA_TASA, ATRIBUTO_TASA);
  }

  private async leerTasa(codigo: string): Promise<string | null> {
    const { valido, atributos } = await this.catalogo.validarItem(CATALOGO_TASA_IGV, codigo);
    const tasa = atributos?.[ATRIBUTO_TASA];
    return valido && typeof tasa === 'string' ? tasa : null;
  }
}
