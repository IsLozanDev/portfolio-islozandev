import type { CorreoTitularArco, CorreoTitularComando } from '../../src/application/ports/correo-titular-arco.port.js';
import type { CalendarioArco, DocumentoIdentidadArco, PlazosArco, TitularPersona } from '../../src/application/ports/dependencias-externas-arco.port.js';
import type {
  FiltroSolicitudesArco,
  ListadoSolicitudesArco,
  RepositorioSolicitudesArco,
  UmbralArcoPendiente,
  UmbralesArcoPendientes,
} from '../../src/application/ports/solicitudes-arco.port.js';
import type { EstadoArco } from '../../src/domain/arco/derechos-arco.js';
import { CATEGORIA_DOCUMENTO_IDENTIDAD, ENTIDAD_SOLICITUD_ARCO, type DocumentoArco } from '../../src/domain/arco/documento-identidad.js';
import { ConflictoVersionArcoError, SolicitudArcoDistintaError } from '../../src/domain/arco/errores-arco.js';
import { diaSiguiente } from '../../src/domain/arco/fechas-arco.js';
import { PARAMETROS_PLAZO_ARCO, type ParametroPlazoArco } from '../../src/domain/arco/plazo-arco.js';
import { SolicitudArco } from '../../src/domain/arco/solicitud-arco.js';

/** Copia por valor: el repositorio en memoria no comparte el agregado con el caso de uso, como la base. */
const copia = (solicitud: SolicitudArco): SolicitudArco => SolicitudArco.reconstituir(solicitud.id, solicitud.version, structuredClone({ ...solicitud.datos }));

export class RepositorioSolicitudesArcoMemoria implements RepositorioSolicitudesArco {
  readonly guardadas = new Map<string, SolicitudArco>();

  async porId(id: string): Promise<SolicitudArco | null> {
    const solicitud = this.guardadas.get(id);
    return solicitud ? copia(solicitud) : null;
  }

  async listar({ estado, derecho, vencidas, pagina, tamano }: FiltroSolicitudesArco, hoy: string): Promise<ListadoSolicitudesArco> {
    const todas = [...this.guardadas.values()].filter(
      (solicitud) =>
        (!estado || solicitud.datos.estado === estado) &&
        (!derecho || solicitud.datos.derecho === derecho) &&
        (vencidas === undefined || solicitud.vencidaAl(hoy) === vencidas),
    );
    return { items: todas.slice((pagina - 1) * tamano, pagina * tamano).map(copia), total: todas.length };
  }

  async agregar(solicitud: SolicitudArco): Promise<void> {
    if (this.guardadas.has(solicitud.id)) throw new SolicitudArcoDistintaError();
    this.guardadas.set(solicitud.id, copia(solicitud));
  }

  async actualizar(solicitud: SolicitudArco, versionLeida: number): Promise<void> {
    if (this.guardadas.get(solicitud.id)?.version !== versionLeida) throw new ConflictoVersionArcoError();
    this.guardadas.set(solicitud.id, copia(solicitud));
  }

  /** Lo que hará el spec 65 al atenderla: aquí solo cambia el estado guardado. */
  cambiarEstado(id: string, estado: EstadoArco): void {
    const guardada = this.guardadas.get(id);
    if (guardada) this.guardadas.set(id, SolicitudArco.reconstituir(id, guardada.version + 1, { ...guardada.datos, estado }));
  }

  /** Lo que devolvería aud.arco_por_alertar. */
  umbrales(tenantId: string): UmbralesArcoPendientes {
    return {
      listar: async (hoy: string, limite: number): Promise<UmbralArcoPendiente[]> =>
        [...this.guardadas.values()]
          .flatMap((solicitud) => solicitud.umbralesPendientes(hoy).map((umbral) => ({ tenantId, solicitudId: solicitud.id, umbral })))
          .slice(0, limite),
    };
  }
}

const DOMINGO = 0;
const SABADO = 6;

/** Lunes a viernes, el sábado según `sabadoHabil`, y sin los feriados dados. */
export class CalendarioMemoria implements CalendarioArco {
  sabadoHabil = true;
  consultas = 0;

  constructor(readonly feriados = new Set<string>()) {}

  async esDiaHabil(fecha: string): Promise<boolean> {
    this.consultas += 1;
    const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay();
    if (dia === DOMINGO || this.feriados.has(fecha)) return false;
    return dia !== SABADO || this.sabadoHabil;
  }

  async sumarDiasHabiles(fecha: string, dias: number): Promise<string> {
    let actual = fecha;
    for (let contados = 0; contados < dias; ) {
      actual = diaSiguiente(actual);
      if (await this.esDiaHabil(actual)) contados += 1;
    }
    return actual;
  }
}

export class PlazosMemoria implements PlazosArco {
  readonly dias = new Map<ParametroPlazoArco, number>([
    [PARAMETROS_PLAZO_ARCO.acceso, 20],
    [PARAMETROS_PLAZO_ARCO.otros, 10],
  ]);

  async diasHabiles(parametro: ParametroPlazoArco): Promise<number> {
    return this.dias.get(parametro) ?? 0;
  }
}

/** ARC en memoria: `disponible(archivoId, solicitudId)` deja un DOCUMENTO_IDENTIDAD listo para esa solicitud. */
export class DocumentosMemoria implements DocumentoIdentidadArco {
  readonly archivos = new Map<string, DocumentoArco>();

  disponible(archivoId: string, solicitudId: string, cambios: Partial<DocumentoArco> = {}): void {
    this.archivos.set(archivoId, { categoria: CATEGORIA_DOCUMENTO_IDENTIDAD, entidadTipo: ENTIDAD_SOLICITUD_ARCO, entidadId: solicitudId, estado: 'DISPONIBLE', ...cambios });
  }

  async describir(archivoId: string): Promise<DocumentoArco | null> {
    return this.archivos.get(archivoId) ?? null;
  }
}

export class TitularesMemoria implements TitularPersona {
  readonly personas = new Map<string, string>();

  async personaId(tipoDocumento: string, numeroDocumento: string): Promise<string | null> {
    return this.personas.get(`${tipoDocumento}:${numeroDocumento}`) ?? null;
  }
}

/** Como NOT: la misma clave de idempotencia no deja un segundo mensaje. */
export class CorreoTitularMemoria implements CorreoTitularArco {
  readonly enviados = new Map<string, CorreoTitularComando>();

  async enviar(comando: CorreoTitularComando): Promise<void> {
    if (!this.enviados.has(comando.claveIdempotencia)) this.enviados.set(comando.claveIdempotencia, comando);
  }
}
