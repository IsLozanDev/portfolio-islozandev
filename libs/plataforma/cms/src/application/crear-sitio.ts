import { Dominio } from '../domain/dominio.js';
import { ProductoSinSitioError, SitioYaExisteError, SubdominioNoDisponibleError } from '../domain/errores.js';
import { Host } from '../domain/host.js';
import { Sitio } from '../domain/sitio.js';
import { Subdominio } from '../domain/subdominio.js';
import { ACCIONES_CMS, actorDe, ENTIDAD_AUDITADA_SITIO, publicarEventos, type DependenciasCms } from './dependencias-cms.js';
import { productosHabilitados } from './productos-con-sitio.js';
import { vistaDe, type VistaSitio } from './vista-sitio.js';

export interface CrearSitioComando {
  productoCodigo: string;
  subdominio: string;
}

/**
 * TR-RF-119: crea el sitio del tenant para un producto con su subdominio `ACTIVO` y la marca por defecto, en una
 * transacción con sus eventos y su auditoría (TR-CA-289, TR-CA-291).
 */
export class CrearSitio {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(comando: CrearSitioComando): Promise<VistaSitio> {
    const { unidadDeTrabajo, contexto, reloj, ids, sitios, dominios, lecturaPublica, publicador, auditoria } = this.dependencias;
    const subdominio = Subdominio.crear(comando.subdominio);
    const actor = actorDe(contexto);
    // Fuera de la transacción: lee por otra conexión. Es un aviso temprano; la garantía es el índice único.
    if (await lecturaPublica.subdominioOcupado(subdominio.valor)) throw new SubdominioNoDisponibleError();

    return unidadDeTrabajo.run(async () => {
      const dominioBase = await this.dominioBaseHabilitado(comando.productoCodigo);
      if (await sitios.porProducto(comando.productoCodigo)) throw new SitioYaExisteError(comando.productoCodigo);

      const ahora = reloj.now();
      const { tenantId } = contexto.current();
      const sitio = Sitio.crear({ id: ids.next(), tenantId, productoCodigo: comando.productoCodigo, subdominio, dominioBase, actor, ahora });
      const dominio = Dominio.subdominioActivo({
        id: ids.next(),
        tenantId,
        sitioId: sitio.id,
        productoCodigo: sitio.productoCodigo,
        host: Host.crear(subdominio.hostBajo(dominioBase)),
        ahora,
      });
      await sitios.insertar(sitio);
      await dominios.insertar(dominio);
      await publicarEventos(publicador, sitio, dominio);
      await auditoria.registrar({
        accion: ACCIONES_CMS.crearSitio,
        entidadTipo: ENTIDAD_AUDITADA_SITIO,
        entidadId: sitio.id,
        despues: { producto_codigo: sitio.productoCodigo, subdominio: sitio.subdominio, host: dominio.host },
      });
      return vistaDe(this.dependencias, sitio);
    });
  }

  private async dominioBaseHabilitado(productoCodigo: string): Promise<string> {
    const habilitado = (await productosHabilitados(this.dependencias)).find((producto) => producto.productoCodigo === productoCodigo);
    if (!habilitado) throw new ProductoSinSitioError(productoCodigo);
    return habilitado.dominioBase;
  }
}
