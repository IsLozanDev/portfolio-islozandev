import type { DependenciasCms } from './dependencias-cms.js';

export interface ProductoConSitio {
  productoCodigo: string;
  dominioBase: string;
}

/** Productos con dominio base y suscripción vigente del tenant: los que admiten sitio. Dentro de la transacción. */
export async function productosHabilitados(dependencias: Pick<DependenciasCms, 'dominiosBase' | 'suscripciones'>): Promise<ProductoConSitio[]> {
  const [dominiosBase, vigentes] = await Promise.all([dependencias.dominiosBase.todos(), dependencias.suscripciones.productosVigentes()]);
  return vigentes
    .filter((productoCodigo) => dominiosBase[productoCodigo])
    .sort()
    .map((productoCodigo) => ({ productoCodigo, dominioBase: dominiosBase[productoCodigo] }));
}
