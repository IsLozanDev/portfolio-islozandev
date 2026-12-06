import type { Clock, IdGenerator } from '@vitrina/plataforma/kernel';
import type { IntegridadRota } from '../../domain/eventos.js';
import { anioEnPeru, codigoIncidente } from '../../domain/incidente/codigo-incidente.js';
import { Incidente } from '../../domain/incidente/incidente.js';
import type { AuditoriaPort } from '../ports/auditoria.port.js';
import type { ContadorIncidentes, RepositorioIncidentes } from '../ports/repositorio-incidentes.port.js';
import type { EjecutarEnTenant, TenantOperador } from '../ports/tenant-operador.port.js';
import { ACCIONES_INCIDENTE, auditarIncidente } from './auditoria-incidente.js';

export interface DependenciasBorradorIntegridad {
  reloj: Clock;
  ids: IdGenerator;
  auditoria: AuditoriaPort;
  repositorio: RepositorioIncidentes;
  contador: ContadorIncidentes;
  tenantOperador: TenantOperador;
  /** El evento llega en la transacción del tenant roto; el incidente vive en el del operador. */
  enTenant: EjecutarEnTenant;
}

export interface RoturaDeIntegridad {
  eventId: string;
  /** Tenant cuya cadena se rompió: el afectado. */
  tenantId: string;
  payload: IntegridadRota;
}

/**
 * `aud.integridad.rota` → incidente BORRADOR sin plazo en el tenant operador (spec 63). No toda rotura afecta datos
 * personales: el plazo corre recién cuando un operador lo confirma. Una rotura, un borrador: además de
 * `sync.evento_procesado`, se busca por `evento_origen_id` (único en la tabla).
 */
export class CrearBorradorPorIntegridad {
  constructor(private readonly dependencias: DependenciasBorradorIntegridad) {}

  async ejecutar(rotura: RoturaDeIntegridad): Promise<void> {
    const { tenantOperador, enTenant } = this.dependencias;
    const operadorId = await tenantOperador.id();
    await enTenant(operadorId, () => this.crearSiFalta(rotura, operadorId));
  }

  private async crearSiFalta(rotura: RoturaDeIntegridad, operadorId: string): Promise<void> {
    const { repositorio, contador, reloj, ids, auditoria } = this.dependencias;
    if (await repositorio.porEventoOrigen(rotura.eventId)) return;
    const ahora = reloj.now();
    const anio = anioEnPeru(ahora);
    const borrador = Incidente.crearBorradorPorIntegridad({
      id: ids.next(),
      tenantId: operadorId,
      codigo: codigoIncidente(anio, await contador.siguiente(anio)),
      eventoOrigenId: rotura.eventId,
      tenantAfectadoId: rotura.tenantId,
      descripcion: descripcionDeRotura(rotura.payload),
      ahora,
    });
    await repositorio.agregar(borrador);
    await auditarIncidente(auditoria, ACCIONES_INCIDENTE.crearBorrador, borrador);
  }
}

/** Solo lo que trae el evento: números de la cadena, motivo y modo. Sin datos personales. */
export function descripcionDeRotura({ numero_roto, motivo, modo, desde_numero }: IntegridadRota): string {
  return `Rotura de la cadena de auditoría detectada por la verificación ${modo} desde el número ${desde_numero}: motivo ${motivo} en el número ${numero_roto}. Confirmar si afectó datos personales.`;
}
