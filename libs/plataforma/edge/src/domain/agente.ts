import { AggregateRoot } from '@vitrina/plataforma/kernel';
import type { LlavePublicaEdge } from '@vitrina/shared/contracts';
import { AGREGADO_AGENTE, EVENTOS_EDGE, VERSION_ESQUEMA_EDGE, type AgenteEnrolado, type AgenteRevocado } from './eventos-edge.js';
import type { LlavePublica } from './llave-publica.js';

export interface AgenteProps {
  tenantId: string;
  sucursalId: string;
  nombreEquipo: string;
  sistemaOperativo: string;
  versionAgente: string;
  llavePublica: LlavePublicaEdge;
  huellaLlave: string;
  enroladoEn: Date;
  ultimaConexionEn: Date | null;
  revocadoEn: Date | null;
  revocadoPor: string | null;
}

export interface DatosEnrolamiento {
  id: string;
  tenantId: string;
  sucursalId: string;
  nombreEquipo: string;
  sistemaOperativo: string;
  versionAgente: string;
  llave: LlavePublica;
  ahora: Date;
}

/** Equipo enrolado en una sucursal. Revocar es definitivo: para volver, se enrola como otro agente. */
export class Agente extends AggregateRoot {
  private constructor(
    id: string,
    version: number,
    private props: AgenteProps,
  ) {
    super(id, version);
  }

  static enrolar({ id, llave, ahora, ...datos }: DatosEnrolamiento): Agente {
    const agente = new Agente(id, 0, {
      ...datos,
      llavePublica: llave.jwk,
      huellaLlave: llave.huella,
      enroladoEn: ahora,
      ultimaConexionEn: null,
      revocadoEn: null,
      revocadoPor: null,
    });
    const payload: AgenteEnrolado = { agente_id: id, sucursal_id: datos.sucursalId, version_agente: datos.versionAgente };
    agente.publicar(EVENTOS_EDGE.agenteEnrolado, payload);
    return agente;
  }

  static reconstituir(id: string, version: number, props: AgenteProps): Agente {
    return new Agente(id, version, { ...props });
  }

  get datos(): Readonly<AgenteProps> {
    return this.props;
  }

  get revocado(): boolean {
    return this.props.revocadoEn !== null;
  }

  revocar(actor: string, ahora: Date): void {
    this.props = { ...this.props, revocadoEn: ahora, revocadoPor: actor };
    const payload: AgenteRevocado = { agente_id: this.id, sucursal_id: this.props.sucursalId };
    this.publicar(EVENTOS_EDGE.agenteRevocado, payload);
  }

  private publicar(eventType: string, payload: AgenteEnrolado | AgenteRevocado): void {
    this.raise({ eventType, aggregateType: AGREGADO_AGENTE, schemaVersion: VERSION_ESQUEMA_EDGE, payload });
  }
}
