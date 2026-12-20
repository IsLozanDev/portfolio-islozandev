import type { Dominio } from '../domain/dominio.js';
import type { Sitio } from '../domain/sitio.js';
import type { DependenciasCms } from './dependencias-cms.js';
import { resolverMarcoDelSitio, type MarcoResuelto } from './resolver-marco.js';
import { vistaMarca, type VistaMarca } from './vista-sitio.js';

/** Un sitio en el que se editan páginas, con lo que pinta la vista previa del 84b. */
export interface SitioDePaginas {
  id: string;
  productoCodigo: string;
  productoNombre: string;
  /** El dominio propio activo; sin él, el subdominio de la plataforma. */
  host: string;
  marca: VistaMarca;
  /** La cabecera y el pie, para la vista previa del editor (84d). */
  marco: MarcoResuelto;
}

type DependenciasListado = Pick<DependenciasCms, 'unidadDeTrabajo' | 'sitios' | 'dominios' | 'nombresProductos' | 'archivosMarca' | 'paginas'>;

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
    const { dominios, nombresProductos, archivosMarca, paginas } = this.dependencias;
    const [vigentes, productoNombre, marca, marco] = await Promise.all([
      dominios.vigentesDelSitio(sitio.id),
      nombresProductos.nombreDe(sitio.productoCodigo),
      vistaMarca(archivosMarca, sitio.marca),
      resolverMarcoDelSitio(paginas, sitio.id, sitio.marco),
    ]);
    return { id: sitio.id, productoCodigo: sitio.productoCodigo, productoNombre, host: hostPrincipal(vigentes), marca, marco };
  }
}

function hostPrincipal(vigentes: readonly Dominio[]): string {
  const propioActivo = vigentes.find((dominio) => dominio.tipo === 'PROPIO' && dominio.estado === 'ACTIVO');
  const subdominio = vigentes.find((dominio) => dominio.tipo === 'SUBDOMINIO');
  return (propioActivo ?? subdominio)?.host ?? '';
}
