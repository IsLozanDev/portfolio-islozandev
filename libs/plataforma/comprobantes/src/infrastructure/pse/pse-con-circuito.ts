import type { CircuitoEnvio } from '../../application/ports/circuito-envio.js';
import type {
  ConsultaCdr,
  ConsultaTicket,
  CredencialesPse,
  DocumentoBaja,
  DocumentoResumen,
  PseOsePort,
} from '../../application/ports/pse-ose.port.js';
import type { DocumentoElectronico } from '../../domain/documento-electronico.js';
import { cuentaComoFalloTecnico } from '../../domain/envio/circuito.js';
import type { RespuestaEnvioAsincrono, RespuestaPse, ResultadoEnvioAsincrono, ResultadoPse } from '../../domain/respuesta-pse.js';

/** El mismo código que el breaker en memoria del 51c: para el calendario del 56 es un error técnico más. */
export const CODIGO_CIRCUITO_ABIERTO = 'CIRCUITO_ABIERTO';

function circuitoAbierto(): RespuestaPse {
  return { resultado: 'ERROR_TECNICO', codigo: CODIGO_CIRCUITO_ABIERTO, descripcion: null, observaciones: [] };
}

function circuitoAbiertoAsincrono(): RespuestaEnvioAsincrono {
  return { resultado: 'ERROR_TECNICO', ticket: null, codigo: CODIGO_CIRCUITO_ABIERTO, descripcion: null };
}

/**
 * El circuito compartido delante del adaptador (spec 56b). Con el circuito abierto no llama al proveedor. Una
 * respuesta `CIRCUITO_ABIERTO` del breaker en memoria tampoco llegó al proveedor: no se cuenta. La consulta del CDR
 * va a otro servicio (billConsultService) y pasa sin circuito. El resumen, la baja y la consulta del ticket (spec 55)
 * van al billService y pasan por el circuito, igual que el envío.
 */
export class PseConCircuito implements PseOsePort {
  constructor(
    private readonly proveedor: string,
    private readonly adaptador: PseOsePort,
    private readonly circuito: CircuitoEnvio,
  ) {}

  enviarComprobante(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse> {
    return this.conCircuito(credenciales, circuitoAbierto, () => this.adaptador.enviarComprobante(credenciales, documento));
  }

  enviarResumen(credenciales: CredencialesPse, resumen: DocumentoResumen): Promise<RespuestaEnvioAsincrono> {
    return this.conCircuito(credenciales, circuitoAbiertoAsincrono, () => this.adaptador.enviarResumen(credenciales, resumen));
  }

  enviarBaja(credenciales: CredencialesPse, baja: DocumentoBaja): Promise<RespuestaEnvioAsincrono> {
    return this.conCircuito(credenciales, circuitoAbiertoAsincrono, () => this.adaptador.enviarBaja(credenciales, baja));
  }

  consultarTicket(credenciales: CredencialesPse, consulta: ConsultaTicket): Promise<RespuestaPse> {
    return this.conCircuito(credenciales, circuitoAbierto, () => this.adaptador.consultarTicket(credenciales, consulta));
  }

  consultarCdr(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse> {
    return this.adaptador.consultarCdr(credenciales, consulta);
  }

  private async conCircuito<Respuesta extends { resultado: ResultadoPse | ResultadoEnvioAsincrono; codigo: string | null }>(
    credenciales: CredencialesPse,
    abierto: () => Respuesta,
    llamar: () => Promise<Respuesta>,
  ): Promise<Respuesta> {
    if (!(await this.circuito.permitir(this.proveedor, credenciales.ambiente))) return abierto();
    const respuesta = await llamar();
    if (respuesta.codigo !== CODIGO_CIRCUITO_ABIERTO) {
      await this.circuito.registrar(this.proveedor, credenciales.ambiente, cuentaComoFalloTecnico(respuesta.resultado));
    }
    return respuesta;
  }
}
