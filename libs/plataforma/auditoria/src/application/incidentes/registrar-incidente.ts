import { anioEnPeru, codigoIncidente } from '../../domain/incidente/codigo-incidente.js';
import { TenantAfectadoInexistenteError } from '../../domain/incidente/errores-incidente.js';
import { Incidente, type DatosEditables } from '../../domain/incidente/incidente.js';
import type { DatosTenantsAfectados } from '../ports/datos-tenants-afectados.port.js';
import type { ContadorIncidentes } from '../ports/repositorio-incidentes.port.js';
import { ACCIONES_INCIDENTE, auditarIncidente } from './auditoria-incidente.js';
import { publicarEventos, type DependenciasIncidentes } from './dependencias-incidentes.js';

export interface DependenciasRegistroIncidente extends DependenciasIncidentes {
  contador: ContadorIncidentes;
  tenantsAfectados: DatosTenantsAfectados;
}

export interface ComandoRegistrarIncidente extends DatosEditables {
  fechaConocimiento: Date;
  descripcion: string;
  tenantsAfectados: string[];
}

/** Registro manual desde la consola: queda ABIERTO y el plazo de 48 h corre (TR-RF-091). Publica aud.incidente.registrado. */
export class RegistrarIncidente {
  constructor(private readonly dependencias: DependenciasRegistroIncidente) {}

  async ejecutar(comando: ComandoRegistrarIncidente): Promise<Incidente> {
    const { unidadDeTrabajo, verificador } = this.dependencias;
    await verificador.exigir();
    await this.exigirTenantsExistentes(comando.tenantsAfectados);
    return unidadDeTrabajo.run(() => this.registrar(comando));
  }

  private async exigirTenantsExistentes(tenantIds: readonly string[]): Promise<void> {
    const unicos = [...new Set(tenantIds)];
    const existentes = await this.dependencias.tenantsAfectados.buscar(unicos);
    if (existentes.length !== unicos.length) throw new TenantAfectadoInexistenteError();
  }

  private async registrar(comando: ComandoRegistrarIncidente): Promise<Incidente> {
    const { contexto, reloj, ids, contador, repositorio, eventos, auditoria } = this.dependencias;
    const ahora = reloj.now();
    const anio = anioEnPeru(ahora);
    const { tenantId, actorId } = contexto.current();
    const incidente = Incidente.registrar({
      ...comando,
      id: ids.next(),
      tenantId,
      codigo: codigoIncidente(anio, await contador.siguiente(anio)),
      registradoPor: actorId ?? null,
      ahora,
    });
    await repositorio.agregar(incidente);
    await publicarEventos(eventos, incidente);
    await auditarIncidente(auditoria, ACCIONES_INCIDENTE.registrar, incidente);
    return incidente;
  }
}
