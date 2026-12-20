import { ConflictoVersionError, MarcoInvalidoError, SitioNoEncontradoError } from '../domain/errores.js';
import { MarcoSitio } from '../domain/marco.js';
import type { Pagina } from '../domain/pagina.js';
import type { Sitio } from '../domain/sitio.js';
import { ACCIONES_CMS, actorDe, ENTIDAD_AUDITADA_SITIO, publicarEventos, type DependenciasCms } from './dependencias-cms.js';
import { anclasActuales } from './resolver-marco.js';
import { vistaDe, type VistaSitio } from './vista-sitio.js';

export interface CambiarMarcoComando {
  /** El marco completo, sin validar: lo valida el dominio para responder 422 `MARCO_INVALIDO` con el campo. */
  marco: unknown;
  /** La versión del sitio que el cliente leyó (bloqueo optimista). */
  version: number;
}

/**
 * Reemplaza la cabecera y el pie del sitio (84d). Cada página enlazada debe ser del sitio, y cada ancla, existir en el
 * contenido actual de su página. Se aplica de inmediato, sin borrador, como la marca.
 */
export class CambiarMarco {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(sitioId: string, comando: CambiarMarcoComando): Promise<VistaSitio> {
    const { unidadDeTrabajo, contexto, reloj, sitios, publicador, auditoria } = this.dependencias;
    const marco = MarcoSitio.crear(comando.marco);
    const actor = actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const sitio = await sitios.porId(sitioId);
      if (!sitio) throw new SitioNoEncontradoError();
      if (sitio.version !== comando.version) throw new ConflictoVersionError();
      await this.exigirDestinosDelSitio(sitio, marco);

      const antes = sitio.marco.datos;
      sitio.cambiarMarco(marco, actor, reloj.now());
      await sitios.actualizar(sitio, comando.version);
      await publicarEventos(publicador, sitio);
      await auditoria.registrar({
        accion: ACCIONES_CMS.cambiarMarco,
        entidadTipo: ENTIDAD_AUDITADA_SITIO,
        entidadId: sitio.id,
        antes: { ...antes },
        despues: { ...marco.datos },
      });
      return vistaDe(this.dependencias, sitio);
    });
  }

  private async exigirDestinosDelSitio(sitio: Sitio, marco: MarcoSitio): Promise<void> {
    const destinos = marco.destinosEnlazados();
    if (destinos.length === 0) return;
    const paginas = new Map((await this.dependencias.paginas.listarDelSitio(sitio.id)).map((pagina): [string, Pagina] => [pagina.id, pagina]));
    for (const { campo, paginaId, ancla } of destinos) {
      const pagina = paginas.get(paginaId);
      if (!pagina) throw new MarcoInvalidoError(`${campo}/pagina_id`, 'no es una página de este sitio');
      if (ancla !== undefined && !anclasActuales(pagina).includes(ancla)) {
        throw new MarcoInvalidoError(`${campo}/ancla`, 'la página no tiene una sección con esa ancla');
      }
    }
  }
}
