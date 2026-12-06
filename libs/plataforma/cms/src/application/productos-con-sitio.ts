import type { DependenciasCms } from './dependencias-cms.js';

export interface ProductoConSitio {
  productoCodigo: string;
  /** De `seg.producto`; sin nombre registrado, el código (spec 83b). */
  productoNombre: string;
  dominioBase: string;
}

/** Productos con dominio base y suscripción vigente del tenant: los que admiten sitio. Dentro de la transacción. */
export async function productosHabilitados(
  dependencias: Pick<DependenciasCms, 'dominiosBase' | 'suscripciones' | 'nombresProductos'>,
): Promise<ProductoConSitio[]> {
  const [dominiosBase, vigentes] = await Promise.all([dependencias.dominiosBase.todos(), dependencias.suscripciones.productosVigentes()]);
  const conDominioBase = vigentes.filter((productoCodigo) => dominiosBase[productoCodigo]).sort();
  return Promise.all(
    conDominioBase.map(async (productoCodigo) => ({
      productoCodigo,
      productoNombre: await dependencias.nombresProductos.nombreDe(productoCodigo),
      dominioBase: dominiosBase[productoCodigo],
    })),
  );
}
