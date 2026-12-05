import { Dominio } from '../domain/dominio.js';
import { DominioNoEncontradoError, DominioPropioExistenteError, ProductoSinSitioError, SitioNoEncontradoError } from '../domain/errores.js';
import { Host } from '../domain/host.js';
import type { Sitio } from '../domain/sitio.js';
import { ACCIONES_CMS, actorDe, ENTIDAD_AUDITADA_DOMINIO, publicarEventos, type DependenciasCms } from './dependencias-cms.js';
import { avanzarVerificacion } from './verificacion-dominio.js';
import { vistaDominio, type VistaDominio } from './vista-sitio.js';

/** TR-CA-290: registra el dominio propio del sitio, `PENDIENTE_DNS` con los registros DNS que el cliente debe crear. */
export class RegistrarDominioPropio {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(sitioId: string, textoHost: string): Promise<VistaDominio> {
    const { unidadDeTrabajo, contexto, reloj, ids, dominios, dominiosBase, proveedorDominios, publicador, auditoria } = this.dependencias;
    const host = Host.crear(textoHost);
    actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const bases = await dominiosBase.todos();
      host.exigirFueraDe(Object.values(bases));
      const sitio = await sitioDelTenant(this.dependencias, sitioId);
      const dominioBase = bases[sitio.productoCodigo];
      if (!dominioBase) throw new ProductoSinSitioError(sitio.productoCodigo);
      const vigentes = await dominios.vigentesDelSitio(sitio.id);
      if (vigentes.some((dominio) => dominio.tipo === 'PROPIO')) throw new DominioPropioExistenteError();

      const dominioId = ids.next();
      const registrosDns = await proveedorDominios.registrar({ dominioId, host: host.valor, dominioBase });
      const dominio = Dominio.registrarPropio({
        id: dominioId,
        tenantId: contexto.current().tenantId,
        sitioId: sitio.id,
        productoCodigo: sitio.productoCodigo,
        host,
        registrosDns,
        ahora: reloj.now(),
      });
      await dominios.insertar(dominio);
      await publicarEventos(publicador, dominio);
      await auditoria.registrar({
        accion: ACCIONES_CMS.registrarDominio,
        entidadTipo: ENTIDAD_AUDITADA_DOMINIO,
        entidadId: dominio.id,
        despues: { sitio_id: sitio.id, host: dominio.host, estado: dominio.estado },
      });
      return vistaDominio(dominio);
    });
  }
}

/** «Verificar de nuevo»: vuelve a `PENDIENTE_DNS` con el plazo de 72 h reiniciado y verifica en el acto. */
export class VerificarDominio {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(sitioId: string, dominioId: string): Promise<VistaDominio> {
    const { unidadDeTrabajo, contexto, reloj, dominios, publicador, auditoria } = this.dependencias;
    actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const dominio = await dominioDelSitio(this.dependencias, sitioId, dominioId);
      const versionLeida = dominio.version;
      const estadoAnterior = dominio.estado;
      const ahora = reloj.now();
      dominio.reiniciarVerificacion(ahora);
      await avanzarVerificacion(this.dependencias, dominio, ahora);
      await dominios.actualizar(dominio, versionLeida);
      await publicarEventos(publicador, dominio);
      await auditoria.registrar({
        accion: ACCIONES_CMS.verificarDominio,
        entidadTipo: ENTIDAD_AUDITADA_DOMINIO,
        entidadId: dominio.id,
        antes: { estado: estadoAnterior },
        despues: { estado: dominio.estado },
      });
      return vistaDominio(dominio);
    });
  }
}

/** Lo deja `RETIRADO` y libera el host en el proveedor; otro sitio puede registrarlo después. */
export class RetirarDominio {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(sitioId: string, dominioId: string): Promise<VistaDominio> {
    const { unidadDeTrabajo, contexto, reloj, dominios, proveedorDominios, publicador, auditoria } = this.dependencias;
    actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const dominio = await dominioDelSitio(this.dependencias, sitioId, dominioId);
      const versionLeida = dominio.version;
      const estadoAnterior = dominio.estado;
      dominio.retirar(reloj.now());
      await dominios.actualizar(dominio, versionLeida);
      await proveedorDominios.retirar(dominio.host);
      await publicarEventos(publicador, dominio);
      await auditoria.registrar({
        accion: ACCIONES_CMS.retirarDominio,
        entidadTipo: ENTIDAD_AUDITADA_DOMINIO,
        entidadId: dominio.id,
        antes: { estado: estadoAnterior },
        despues: { estado: dominio.estado },
      });
      return vistaDominio(dominio);
    });
  }
}

async function sitioDelTenant(dependencias: Pick<DependenciasCms, 'sitios'>, sitioId: string): Promise<Sitio> {
  const sitio = await dependencias.sitios.porId(sitioId);
  if (!sitio) throw new SitioNoEncontradoError();
  return sitio;
}

/** Un dominio de otro sitio u otro tenant no existe para esta ruta (TR-RNF-010). */
async function dominioDelSitio(dependencias: Pick<DependenciasCms, 'dominios'>, sitioId: string, dominioId: string): Promise<Dominio> {
  const dominio = await dependencias.dominios.porId(dominioId);
  if (!dominio || dominio.sitioId !== sitioId) throw new DominioNoEncontradoError();
  return dominio;
}
