import type { DataSource } from 'typeorm';
import type { Clock, EventPublisher, TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { VerificarDominiosPendientes } from '../application/verificar-dominios-pendientes.js';
import { ResolutorDnsNode } from './dns/resolutor-dns.node.js';
import { ProveedorDominiosSimulado } from './dominios/proveedor-dominios.simulado.js';
import { RepositorioDominiosTypeOrm } from './typeorm/dominios.repositorio.js';
import { LecturaPublicaSql } from './typeorm/lectura-publica.sql.js';

export interface OpcionesVerificacionDominios {
  /** Para la lectura entre tenants, fuera de toda transacción. */
  dataSource: Pick<DataSource, 'query'>;
  unidadDeTrabajo: TypeOrmUnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  publicador: EventPublisher;
  avisar: (mensaje: string, datos: Record<string, unknown>) => void;
}

/** La verificación periódica del worker con sus adaptadores: DNS real y proveedor simulado (spec 83). */
export function crearVerificarDominiosPendientes({ dataSource, unidadDeTrabajo, contexto, ...resto }: OpcionesVerificacionDominios): VerificarDominiosPendientes {
  return new VerificarDominiosPendientes({
    ...resto,
    unidadDeTrabajo,
    contexto,
    dominios: new RepositorioDominiosTypeOrm(unidadDeTrabajo, contexto),
    lecturaPublica: new LecturaPublicaSql(dataSource),
    resolutorDns: new ResolutorDnsNode(),
    proveedorDominios: new ProveedorDominiosSimulado(),
  });
}
