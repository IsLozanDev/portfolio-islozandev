import type { Dominio } from '../domain/dominio.js';
import type { Sitio } from '../domain/sitio.js';
import type { DependenciasCms } from './dependencias-cms.js';
import { vistaMarca, type VistaMarca } from './vista-sitio.js';

/** Un sitio en el que se editan páginas, con lo que pinta la vista previa del 84b. */
export interface SitioDePaginas {
  id: string;
  productoCodigo: string;
  productoNombre: string;
  /** El dominio propio activo; sin él, el subdominio de la plataforma. */
  host: string;
  marca: VistaMarca;
}

type DependenciasListado = Pick<DependenciasCms, 'unidadDeTrabajo' | 'sitios' | 'dominios' | 'nombresProductos' | 'archivosMarca'>;

/** Sitios activos del tenant, con `plat.pagina.consultar` y sin exigir `plat.sitio.consultar`. */
export class ListarSitiosDePaginas {
  constructor(private readonly dependencias: DependenciasListado) {}

  ejecutar(): Promise<SitioDePaginas[]> {
    const { unidadDeTrabajo, sitios } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const activos = (await sitios.listar()).filter((sitio) => sitio.activo);
      return Promise.all(activos.map((sitio) => this.sitioDePaginas(sitio)));
    });
  }

  private async sitioDePaginas(sitio: Sitio): Promise<SitioDePaginas> {
    const { dominios, nombresProductos, archivosMarca } = this.dependencias;
    const [vigentes, productoNombre, marca] = await Promise.all([
      dominios.vigentesDelSitio(sitio.id),
      nombresProductos.nombreDe(sitio.productoCodigo),
      vistaMarca(archivosMarca, sitio.marca),
    ]);
    return { id: sitio.id, productoCodigo: sitio.productoCodigo, productoNombre, host: hostPrincipal(vigentes), marca };
  }
}

function hostPrincipal(vigentes: readonly Dominio[]): string {
  const propioActivo = vigentes.find((dominio) => dominio.tipo === 'PROPIO' && dominio.estado === 'ACTIVO');
  const subdominio = vigentes.find((dominio) => dominio.tipo === 'SUBDOMINIO');
  return (propioActivo ?? subdominio)?.host ?? '';
}
