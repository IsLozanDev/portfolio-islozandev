import type { LlavePublicaEdge } from '@vitrina/shared/contracts';

/** `opera`: el tenant está en PRUEBA o ACTIVO y la sucursal, activa. */
export interface CodigoUbicado {
  codigoId: string;
  tenantId: string;
  sucursalId: string;
  opera: boolean;
}

export interface AgenteParaConexion {
  tenantId: string;
  sucursalId: string;
  llavePublica: LlavePublicaEdge;
  revocado: boolean;
  opera: boolean;
}

/** Lecturas de quien todavía no tiene tenant: el equipo que canjea un código o abre el canal. */
export interface LecturaSinTenant {
  codigoPorHash(codigoHash: string): Promise<CodigoUbicado | null>;
  agenteParaConexion(agenteId: string): Promise<AgenteParaConexion | null>;
}
