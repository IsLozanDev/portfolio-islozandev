import type { CircuitoEnvio } from '../../application/ports/circuito-envio.js';
import type { ConsultaCdr, CredencialesPse, PseOsePort } from '../../application/ports/pse-ose.port.js';
import type { DocumentoElectronico } from '../../domain/documento-electronico.js';
import { cuentaComoFalloTecnico } from '../../domain/envio/circuito.js';
import type { RespuestaPse } from '../../domain/respuesta-pse.js';

/** El mismo código que el breaker en memoria del 51c: para el calendario del 56 es un error técnico más. */
export const CODIGO_CIRCUITO_ABIERTO = 'CIRCUITO_ABIERTO';

function circuitoAbierto(): RespuestaPse {
  return { resultado: 'ERROR_TECNICO', codigo: CODIGO_CIRCUITO_ABIERTO, descripcion: null, observaciones: [] };
}

/**
 * El circuito compartido delante del adaptador (spec 56b). Con el circuito abierto no llama al proveedor. Una
 * respuesta `CIRCUITO_ABIERTO` del breaker en memoria tampoco llegó al proveedor: no se cuenta. La consulta del CDR
 * va a otro servicio (billConsultService) y pasa sin circuito.
 */
export class PseConCircuito implements PseOsePort {
  constructor(
    private readonly proveedor: string,
    private readonly adaptador: PseOsePort,
    private readonly circuito: CircuitoEnvio,
  ) {}

  async enviarComprobante(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse> {
    if (!(await this.circuito.permitir(this.proveedor, credenciales.ambiente))) return circuitoAbierto();
    const respuesta = await this.adaptador.enviarComprobante(credenciales, documento);
    if (respuesta.codigo !== CODIGO_CIRCUITO_ABIERTO) {
      await this.circuito.registrar(this.proveedor, credenciales.ambiente, cuentaComoFalloTecnico(respuesta.resultado));
    }
    return respuesta;
  }

  consultarCdr(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse> {
    return this.adaptador.consultarCdr(credenciales, consulta);
  }
}
