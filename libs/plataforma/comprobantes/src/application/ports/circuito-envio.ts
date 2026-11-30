import type { AmbienteEmisor } from '../../domain/estado-emisor.js';

/**
 * Circuito de envío por proveedor y ambiente, compartido por todos los workers (spec 56b). Nunca lanza: si el
 * almacén del circuito no responde, se comporta como CERRADO y la venta no se bloquea (TR-RNF-007).
 */
export interface CircuitoEnvio {
  /** `false` con el circuito abierto, o en SEMIABIERTO cuando otro worker ya tomó el envío de prueba. */
  permitir(proveedor: string, ambiente: AmbienteEmisor): Promise<boolean>;
  registrar(proveedor: string, ambiente: AmbienteEmisor, fueFalloTecnico: boolean): Promise<void>;
}
