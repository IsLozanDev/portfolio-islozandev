/** Los mismos que el CHECK de fe.entrega.origen. */
export const ORIGENES_ENTREGA = ['AUTOMATICA', 'MANUAL'] as const;
export type OrigenEntrega = (typeof ORIGENES_ENTREGA)[number];

/**
 * Un envío del comprobante al adquirente por TR-NOT (spec 59). Solo inserción: el estado del correo sigue en NOT,
 * por `mensajeId`. `destinoHash` es el hash de NOT: el correo en claro no sale de ntf (TR-RNF-026).
 */
export interface Entrega {
  id: string;
  comprobanteId: string;
  mensajeId: string;
  origen: OrigenEntrega;
  destinoHash: string;
  conXml: boolean;
  /** null en las automáticas. */
  solicitadoPor: string | null;
  creadoEn: Date;
}
