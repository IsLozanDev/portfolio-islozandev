import { exigirDocumentoIdentidad } from '../../domain/arco/documento-identidad.js';
import { SolicitudArcoDistintaError } from '../../domain/arco/errores-arco.js';
import { numeroArco } from '../../domain/arco/numero-arco.js';
import { diaHabilDeAlerta, parametroDePlazo, type PlazoArco } from '../../domain/arco/plazo-arco.js';
import { SolicitudArco, type PedidoArco, type PedidoArcoValido } from '../../domain/arco/solicitud-arco.js';
import { anioEnPeru } from '../../domain/incidente/codigo-incidente.js';
import type { CalendarioArco, DocumentoIdentidadArco, PlazosArco, TitularPersona } from '../ports/dependencias-externas-arco.port.js';
import type { ContadorArco } from '../ports/solicitudes-arco.port.js';
import { ACCIONES_ARCO, auditarSolicitudArco } from './auditoria-arco.js';
import { publicarEventos, type DependenciasArco } from './dependencias-arco.js';

export interface DependenciasRegistroArco extends DependenciasArco {
  contador: ContadorArco;
  documentos: DocumentoIdentidadArco;
  titulares: TitularPersona;
  plazos: PlazosArco;
  calendario: CalendarioArco;
}

/**
 * TR-RF-088: el responsable de datos registra el pedido del titular. Queda REGISTRADA con número, vencimiento y fechas
 * de alerta en días hábiles, y publica `arco.solicitado`. Idempotente por id: el mismo pedido devuelve la solicitud
 * existente; otro pedido con ese id, 409.
 */
export class RegistrarSolicitudArco {
  constructor(private readonly dependencias: DependenciasRegistroArco) {}

  async ejecutar(pedido: PedidoArco): Promise<SolicitudArco> {
    const valido = SolicitudArco.validar(pedido, this.dependencias.reloj.now());
    return this.dependencias.unidadDeTrabajo.run(() => this.registrarUnaVez(valido));
  }

  private async registrarUnaVez(pedido: PedidoArcoValido): Promise<SolicitudArco> {
    const existente = await this.dependencias.repositorio.porId(pedido.id);
    if (!existente) return this.registrar(pedido);
    if (!existente.coincideCon(pedido)) throw new SolicitudArcoDistintaError();
    return existente;
  }

  private async registrar(pedido: PedidoArcoValido): Promise<SolicitudArco> {
    const { contexto, reloj, documentos, titulares, contador, repositorio, eventos, auditoria } = this.dependencias;
    exigirDocumentoIdentidad(await documentos.describir(pedido.documentoArchivoId), pedido.id);
    const ahora = reloj.now();
    const anio = anioEnPeru(ahora);
    const { tenantId, actorId } = contexto.current();
    const solicitud = SolicitudArco.registrar(
      {
        pedido,
        tenantId,
        numero: numeroArco(anio, await contador.siguiente(anio)),
        personaTitularId: await titulares.personaId(pedido.titular.tipoDocumento, pedido.titular.numeroDocumento),
        registradaPor: actorId ?? null,
      },
      await this.calcularPlazo(pedido),
      ahora,
    );
    await repositorio.agregar(solicitud);
    await publicarEventos(eventos, solicitud);
    await auditarSolicitudArco(auditoria, ACCIONES_ARCO.registrar, solicitud);
    return solicitud;
  }

  /** Días hábiles desde la recepción, sin contarla: el parámetro se copia y un cambio posterior no mueve la solicitud. */
  private async calcularPlazo(pedido: PedidoArcoValido): Promise<PlazoArco> {
    const { plazos, calendario } = this.dependencias;
    const diasHabiles = await plazos.diasHabiles(parametroDePlazo(pedido.derecho));
    const fechaTrasDiasHabiles = (dias: number) => calendario.sumarDiasHabiles(pedido.recibidaEn, dias);
    return {
      diasHabiles,
      venceEn: await fechaTrasDiasHabiles(diasHabiles),
      alerta50En: await fechaTrasDiasHabiles(diaHabilDeAlerta(diasHabiles, 50)),
      alerta80En: await fechaTrasDiasHabiles(diaHabilDeAlerta(diasHabiles, 80)),
    };
  }
}
