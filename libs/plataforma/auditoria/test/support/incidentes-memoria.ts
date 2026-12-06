import { ForbiddenError, type DomainEvent } from '@vitrina/plataforma/kernel';
import type { EntradaAuditoria } from '../../src/domain/entradas.js';
import type { AuditoriaPort } from '../../src/application/ports/auditoria.port.js';
import type { DatosTenantsAfectados, TenantAfectado } from '../../src/application/ports/datos-tenants-afectados.port.js';
import type {
  ContadorIncidentes,
  FiltroIncidentes,
  ListadoIncidentes,
  RepositorioIncidentes,
  UmbralesPendientes,
  UmbralPendiente,
} from '../../src/application/ports/repositorio-incidentes.port.js';
import type { VerificadorOperador } from '../../src/application/ports/verificador-operador.port.js';
import { ConflictoVersionIncidenteError } from '../../src/domain/incidente/errores-incidente.js';
import { Incidente } from '../../src/domain/incidente/incidente.js';

/** Copia por valor: el repositorio en memoria no comparte el agregado con el caso de uso, como la base. */
const copia = (incidente: Incidente): Incidente => Incidente.reconstituir(incidente.id, incidente.version, structuredClone({ ...incidente.datos }));

export class RepositorioIncidentesMemoria implements RepositorioIncidentes {
  readonly guardados = new Map<string, Incidente>();

  async porId(id: string): Promise<Incidente | null> {
    const incidente = this.guardados.get(id);
    return incidente ? copia(incidente) : null;
  }

  async porEventoOrigen(eventoOrigenId: string): Promise<Incidente | null> {
    const incidente = [...this.guardados.values()].find((candidato) => candidato.datos.eventoOrigenId === eventoOrigenId);
    return incidente ? copia(incidente) : null;
  }

  async listar({ estado, pagina, tamano }: FiltroIncidentes): Promise<ListadoIncidentes> {
    const todos = [...this.guardados.values()].filter((incidente) => !estado || incidente.datos.estado === estado);
    return { items: todos.slice((pagina - 1) * tamano, pagina * tamano).map(copia), total: todos.length };
  }

  async agregar(incidente: Incidente): Promise<void> {
    this.guardados.set(incidente.id, copia(incidente));
  }

  async actualizar(incidente: Incidente, versionLeida: number): Promise<void> {
    if (this.guardados.get(incidente.id)?.version !== versionLeida) throw new ConflictoVersionIncidenteError();
    this.guardados.set(incidente.id, copia(incidente));
  }

  /** Lo que devolvería aud.incidentes_por_alertar. */
  umbrales(tenantId: string): UmbralesPendientes {
    return {
      listar: async (ahora: Date, limite: number): Promise<UmbralPendiente[]> =>
        [...this.guardados.values()]
          .flatMap((incidente) => incidente.umbralesCruzados(ahora).map((umbralHoras) => ({ tenantId, incidenteId: incidente.id, umbralHoras })))
          .slice(0, limite),
    };
  }
}

export class ContadorMemoria implements ContadorIncidentes {
  private readonly ultimos = new Map<number, number>();

  async siguiente(anio: number): Promise<number> {
    const siguiente = (this.ultimos.get(anio) ?? 0) + 1;
    this.ultimos.set(anio, siguiente);
    return siguiente;
  }
}

export class AuditoriaMemoria implements AuditoriaPort {
  readonly entradas: EntradaAuditoria[] = [];
  fallo: Error | null = null;

  async registrar(entrada: EntradaAuditoria): Promise<void> {
    if (this.fallo) throw this.fallo;
    this.entradas.push(entrada);
  }

  async registrarAccesoSensible(): Promise<void> {
    throw new Error('no se usa en incidentes');
  }
}

export class PublicadorMemoria {
  readonly eventos: DomainEvent[] = [];

  async publish(evento: DomainEvent): Promise<void> {
    this.eventos.push(evento);
  }
}

class OperadorRequeridoDePrueba extends ForbiddenError {
  override readonly code = 'OPERADOR_REQUERIDO';
}

export class VerificadorMemoria implements VerificadorOperador {
  esOperador = true;

  async exigir(): Promise<void> {
    if (!this.esOperador) throw new OperadorRequeridoDePrueba('Solo el tenant operador puede gestionar incidentes');
  }
}

export class TenantsAfectadosMemoria implements DatosTenantsAfectados {
  constructor(private readonly tenants: TenantAfectado[]) {}

  async buscar(tenantIds: readonly string[]): Promise<TenantAfectado[]> {
    return tenantIds.flatMap((id) => this.tenants.filter((tenant) => tenant.id === id));
  }
}
