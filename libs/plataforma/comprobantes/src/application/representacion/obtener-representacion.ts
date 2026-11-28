import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import type { Comprobante } from '../../domain/comprobante/comprobante.js';
import { ComprobanteNoEncontradoError, EmisorNoEncontradoError } from '../../domain/errores.js';
import { armarRepresentacion, type EmisorRepresentado } from '../../domain/representacion/armar-representacion.js';
import type { FormatoRepresentacion } from '../../domain/representacion/formato-representacion.js';
import { exigirImprimible, huellaRepresentacion } from '../../domain/representacion/huella-representacion.js';
import type { ArchivosRepresentacion } from '../ports/archivos-representacion.js';
import type { EmpresaEmisora, EmpresaEmisoraPort } from '../ports/empresa-emisora.port.js';
import type { GeneradorRepresentacion } from '../ports/generador-representacion.js';
import type { CatalogosSunat } from '../ports/reglas-emision.js';
import type { RepositorioComprobantes } from '../ports/repositorio-comprobantes.js';
import type { RepositorioEmisores } from '../ports/repositorio-emisores.js';
import type { RepositorioRepresentaciones } from '../ports/repositorio-representaciones.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export interface DependenciasRepresentacion {
  unidadDeTrabajo: UnitOfWork;
  comprobantes: Pick<RepositorioComprobantes, 'porId'>;
  emisores: Pick<RepositorioEmisores, 'porId'>;
  empresas: Pick<EmpresaEmisoraPort, 'obtener'>;
  catalogos: Pick<CatalogosSunat, 'codigoSunatTipoDocumento'>;
  representaciones: RepositorioRepresentaciones;
  archivos: ArchivosRepresentacion;
  generador: GeneradorRepresentacion;
  avisar: Registrar;
}

export type RepresentacionObtenida =
  | { formato: 'A4'; url: string; expiraEn: Date }
  | { formato: 'TICKET80'; nombre: string; pdf: Uint8Array };

/** Sin datos del adquirente (TR-RNF-026): solo ids y el nombre del error. */
export const EVENTO_LOGO_NO_LEIDO = 'fe.representacion.logo_no_leido';
const EXTENSION_PDF = '.pdf';
const ERROR_DESCONOCIDO = 'desconocido';

/** El PDF que se sirve: `pdf` solo si se acaba de generar; si no, se lee de ARC cuando hace falta. */
interface Vigente {
  archivoId: string;
  pdf: Uint8Array | null;
}

interface Asegurada {
  nombre: string;
  vigente: Vigente;
}

interface DatosDelEmisor {
  empresa: EmpresaEmisora;
  emisor: EmisorRepresentado;
  tipoDocumentoSunat: string | null;
}

/**
 * TR-RF-061: la representación impresa de un comprobante del tenant del contexto. Usa el PDF guardado si la huella
 * (estado impreso, hash y versión de la plantilla) no cambió; si cambió, lo genera, lo guarda en ARC y reemplaza la
 * fila. Las lecturas van en transacciones cortas; la generación y la subida, fuera de ellas. `asegurarArchivo` hace lo
 * mismo y devuelve solo el archivo de ARC, para adjuntarlo (spec 59).
 */
export class ObtenerRepresentacion {
  constructor(private readonly dependencias: DependenciasRepresentacion) {}

  async ejecutar(comprobanteId: string, formato: FormatoRepresentacion): Promise<RepresentacionObtenida> {
    const { nombre, vigente } = await this.asegurar(comprobanteId, formato);
    if (formato === 'A4') return { formato, ...(await this.dependencias.archivos.urlDescarga(vigente.archivoId)) };
    return { formato, nombre, pdf: vigente.pdf ?? (await this.dependencias.archivos.leer(vigente.archivoId)) };
  }

  /** El id en ARC del PDF vigente, generado si su huella cambió. Mismos errores que `ejecutar`. */
  async asegurarArchivo(comprobanteId: string, formato: FormatoRepresentacion): Promise<string> {
    const { vigente } = await this.asegurar(comprobanteId, formato);
    return vigente.archivoId;
  }

  private async asegurar(comprobanteId: string, formato: FormatoRepresentacion): Promise<Asegurada> {
    const { unidadDeTrabajo, representaciones } = this.dependencias;
    const { comprobante, guardada } = await unidadDeTrabajo.run(async () => {
      const encontrado = await this.comprobanteImprimible(comprobanteId);
      return { comprobante: encontrado, guardada: await representaciones.obtener(comprobanteId, formato) };
    });
    const { estado, respuesta } = comprobante.datos;
    const huella = huellaRepresentacion(estado, respuesta?.hash ?? null);
    const nombre = `${comprobante.numeroFormateado}${EXTENSION_PDF}`;
    if (guardada?.huella === huella) return { nombre, vigente: { archivoId: guardada.archivoId, pdf: null } };
    return { nombre, vigente: await this.generarYGuardar(comprobante, formato, huella, nombre) };
  }

  /** ComprobanteNoEncontradoError también si es de otro tenant (RLS); ComprobanteRechazadoError si es RECHAZADO. */
  private async comprobanteImprimible(comprobanteId: string): Promise<Comprobante> {
    const comprobante = await this.dependencias.comprobantes.porId(comprobanteId);
    if (!comprobante) throw new ComprobanteNoEncontradoError();
    exigirImprimible(comprobante.datos.estado);
    return comprobante;
  }

  private async generarYGuardar(comprobante: Comprobante, formato: FormatoRepresentacion, huella: string, nombre: string): Promise<Vigente> {
    const { unidadDeTrabajo, generador, archivos, representaciones } = this.dependencias;
    const { empresa, emisor, tipoDocumentoSunat } = await unidadDeTrabajo.run(() => this.datosDelEmisor(comprobante));
    const logo = await this.leerLogo(comprobante.id, empresa.logoArchivoId);
    const representacion = armarRepresentacion(comprobante, empresa, emisor, tipoDocumentoSunat, logo);
    const pdf = await generador.generar(representacion, formato);
    const archivoId = await archivos.guardarPdf(comprobante.id, nombre, pdf);
    await unidadDeTrabajo.run(() => representaciones.guardar({ comprobanteId: comprobante.id, formato, huella, archivoId }));
    return { archivoId, pdf };
  }

  private async datosDelEmisor(comprobante: Comprobante): Promise<DatosDelEmisor> {
    const { empresas, emisores, catalogos } = this.dependencias;
    const { empresaId, emisorId, adquirente } = comprobante.datos;
    const emisor = await emisores.porId(emisorId);
    if (!emisor) throw new EmisorNoEncontradoError();
    return {
      empresa: await empresas.obtener(empresaId),
      emisor: { leyendaPie: emisor.datos.leyendaPie },
      tipoDocumentoSunat: await catalogos.codigoSunatTipoDocumento(adquirente.tipoDocumento),
    };
  }

  /** TR-CA-156: un logo que no se puede leer no impide imprimir; va el nombre en su lugar. */
  private async leerLogo(comprobanteId: string, logoArchivoId: string | null): Promise<Uint8Array | null> {
    if (logoArchivoId === null) return null;
    try {
      return await this.dependencias.archivos.leer(logoArchivoId);
    } catch (error) {
      this.dependencias.avisar(EVENTO_LOGO_NO_LEIDO, {
        comprobante_id: comprobanteId,
        logo_archivo_id: logoArchivoId,
        error: error instanceof Error ? error.name : ERROR_DESCONOCIDO,
      });
      return null;
    }
  }
}
