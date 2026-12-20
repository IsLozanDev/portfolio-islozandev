import { SitioNoEncontradoError } from '../domain/errores.js';
import type { DependenciasCms } from './dependencias-cms.js';
import { productosHabilitados, type ProductoConSitio } from './productos-con-sitio.js';
import { vistaDe, type VistaSitio } from './vista-sitio.js';

type DependenciasConsulta = Pick<DependenciasCms, 'unidadDeTrabajo' | 'sitios' | 'dominios' | 'archivosMarca' | 'nombresProductos' | 'paginas'>;

/** Sitios del tenant del contexto con sus dominios vigentes y la marca con URL firmadas. */
export class ConsultarSitios {
  constructor(private readonly dependencias: DependenciasConsulta) {}

  listar(): Promise<VistaSitio[]> {
    const { unidadDeTrabajo, sitios } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const todos = await sitios.listar();
      return Promise.all(todos.map((sitio) => vistaDe(this.dependencias, sitio)));
    });
  }

  /** Uno de otro tenant no existe (TR-RNF-010). */
  obtener(sitioId: string): Promise<VistaSitio> {
    const { unidadDeTrabajo, sitios } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const sitio = await sitios.porId(sitioId);
      if (!sitio) throw new SitioNoEncontradoError();
      return vistaDe(this.dependencias, sitio);
    });
  }
}

/** Para el panel de crear sitio (83b): productos que admiten sitio y todavía no lo tienen. */
export class ListarProductosConSitio {
  constructor(private readonly dependencias: Pick<DependenciasCms, 'unidadDeTrabajo' | 'sitios' | 'dominiosBase' | 'suscripciones' | 'nombresProductos'>) {}

  ejecutar(): Promise<ProductoConSitio[]> {
    const { unidadDeTrabajo, sitios } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const [habilitados, existentes] = await Promise.all([productosHabilitados(this.dependencias), sitios.listar()]);
      const conSitio = new Set(existentes.map((sitio) => sitio.productoCodigo));
      return habilitados.filter((producto) => !conSitio.has(producto.productoCodigo));
    });
  }
}
