import type { Incidente } from '../../domain/incidente/incidente.js';
import type { TenantAfectado } from './datos-tenants-afectados.port.js';

export interface InformeAnpd {
  incidente: Incidente;
  tenantsAfectados: TenantAfectado[];
  generadoEn: Date;
}

/** Informe para la ANPD en XLSX (spec 63), escrito sobre la respuesta después de auditar la descarga. */
export interface EscritorInformeAnpd {
  escribir(informe: InformeAnpd, destino: NodeJS.WritableStream): Promise<void>;
}

export const ESCRITOR_INFORME_ANPD = Symbol('ESCRITOR_INFORME_ANPD');
