import type { Clock, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import { formatearNumero } from '../domain/comprobante/tipo-comprobante.js';
import { nuevoIntento, type ResultadoEnvio } from '../domain/envio/intento-envio.js';
import type { RepositorioEnvios } from './ports/repositorio-envios.js';

/** Lo que se anota en fe.envio de cada intento. */
export interface ResultadoIntento {
  resultado: ResultadoEnvio;
  codigo: string | null;
  descripcion: string | null;
  duracionMs: number | null;
}

export interface DependenciasIntento {
  envios: RepositorioEnvios;
  ids: IdGenerator;
  contexto: TenantContext;
  reloj: Clock;
}

/** En la transacción activa: el número de intento cuenta los de todo el comprobante. */
export async function insertarIntento(
  { envios, ids, contexto, reloj }: DependenciasIntento,
  comprobanteId: string,
  proveedor: string,
  { resultado, codigo, descripcion, duracionMs }: ResultadoIntento,
): Promise<void> {
  const intento = await envios.siguienteIntento(comprobanteId);
  await envios.registrar(
    nuevoIntento({
      id: ids.next(),
      tenantId: contexto.current().tenantId,
      comprobanteId,
      intento,
      proveedor,
      resultado,
      codigo,
      descripcion,
      enviadoEn: reloj.now(),
      duracionMs,
    }),
  );
}

/** TR-RNF-026: sin datos del adquirente, del documento ni de las credenciales. */
export function referenciaEnLog(comprobante: Comprobante): Record<string, unknown> {
  const { id, emisorId, serie, numero } = comprobante.datos;
  return { comprobante_id: id, emisor_id: emisorId, comprobante: formatearNumero(serie, numero) };
}
