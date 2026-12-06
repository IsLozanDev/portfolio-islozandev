import { ConflictoVersionError, MarcaInvalidaError, SitioNoEncontradoError } from '../domain/errores.js';
import { advertenciasDeContraste, Marca, type AdvertenciaContraste, type DatosMarca } from '../domain/marca.js';
import type { Sitio } from '../domain/sitio.js';
import { ACCIONES_CMS, actorDe, ENTIDAD_AUDITADA_SITIO, publicarEventos, type DependenciasCms } from './dependencias-cms.js';
import { CATEGORIA_FAVICON_SITIO, CATEGORIA_LOGO_SITIO } from './ports/archivos-marca.js';
import { vistaDe, type VistaSitio } from './vista-sitio.js';

export interface CambiarMarcaComando extends DatosMarca {
  /** La versión del sitio que el cliente leyó (bloqueo optimista). */
  version: number;
}

export interface MarcaCambiada {
  sitio: VistaSitio;
  advertencias: AdvertenciaContraste[];
}

/**
 * TR-RNF-027: cambia logo, favicon, colores y tipografía del sitio. Un archivo nuevo debe estar `DISPONIBLE` y
 * asociado a este sitio (TR-RN-027). Un primario sin contraste se guarda con advertencia (TR-RNF-019).
 */
export class CambiarMarca {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(sitioId: string, comando: CambiarMarcaComando): Promise<MarcaCambiada> {
    const { unidadDeTrabajo, contexto, reloj, sitios, publicador, auditoria } = this.dependencias;
    const marca = Marca.crear(comando);
    const actor = actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const sitio = await sitios.porId(sitioId);
      if (!sitio) throw new SitioNoEncontradoError();
      if (sitio.version !== comando.version) throw new ConflictoVersionError();
      await this.exigirArchivosNuevos(sitio, marca);

      const antes = datosAuditados(sitio.marca);
      sitio.cambiarMarca(marca, actor, reloj.now());
      await sitios.actualizar(sitio, comando.version);
      await publicarEventos(publicador, sitio);
      await auditoria.registrar({
        accion: ACCIONES_CMS.cambiarMarca,
        entidadTipo: ENTIDAD_AUDITADA_SITIO,
        entidadId: sitio.id,
        antes,
        despues: datosAuditados(marca),
      });
      return { sitio: await vistaDe(this.dependencias, sitio), advertencias: advertenciasDeContraste(marca) };
    });
  }

  /** Solo los que cambian: un archivo ya guardado se validó al guardarlo. */
  private async exigirArchivosNuevos(sitio: Sitio, marca: Marca): Promise<void> {
    const archivos = [
      { archivoId: marca.logoArchivoId, actual: sitio.marca.logoArchivoId, categoria: CATEGORIA_LOGO_SITIO, campo: 'logo' },
      { archivoId: marca.faviconArchivoId, actual: sitio.marca.faviconArchivoId, categoria: CATEGORIA_FAVICON_SITIO, campo: 'favicon' },
    ];
    for (const { archivoId, actual, categoria, campo } of archivos) {
      if (!archivoId || archivoId === actual) continue;
      const motivo = await this.dependencias.archivosMarca.motivoInvalido(archivoId, sitio.id, categoria);
      if (motivo) throw new MarcaInvalidaError(`el ${campo} no se puede usar (${motivo})`);
    }
  }
}

function datosAuditados(marca: Marca): Record<string, string | null> {
  return {
    logo_archivo_id: marca.logoArchivoId,
    favicon_archivo_id: marca.faviconArchivoId,
    color_primario: marca.colorPrimario,
    color_secundario: marca.colorSecundario,
    tipografia: marca.tipografia,
  };
}
