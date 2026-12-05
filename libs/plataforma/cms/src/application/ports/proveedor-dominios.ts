import type { RegistroDns } from '../../domain/dominio.js';

export interface SolicitudDominio {
  dominioId: string;
  host: string;
  /** El dominio base del producto del sitio: el CNAME apunta bajo él. */
  dominioBase: string;
}

export interface EstadoTls {
  tlsEmitido: boolean;
}

/** Donde se aloja la app web pública: asocia el host y emite su TLS. Adaptador simulado hasta el 85. */
export interface ProveedorDominios {
  /** Los registros que el cliente debe crear en su DNS (CNAME y TXT de verificación). */
  registrar(solicitud: SolicitudDominio): Promise<RegistroDns[]>;
  estado(host: string): Promise<EstadoTls>;
  retirar(host: string): Promise<void>;
}
