import { NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';
import { ERRORES_CANJE_EDGE } from '@vitrina/shared/contracts';

/** HTTP 422 (TR-CA-327). No dice si el código no existe, venció, se usó, se anuló o su local no opera. */
export class CodigoInvalidoError extends ValidationError {
  override readonly code = ERRORES_CANJE_EDGE.codigoInvalido;

  constructor() {
    super('Código inválido o usado');
  }
}

/** HTTP 422. No es una llave pública P-256, trae la parte privada o ya es de otro agente. */
export class LlaveInvalidaError extends ValidationError {
  override readonly code = ERRORES_CANJE_EDGE.llaveInvalida;

  constructor() {
    super('La llave del equipo no es válida');
  }
}

/** HTTP 422. No se generan códigos para una sucursal desactivada. */
export class SucursalInactivaError extends ValidationError {
  override readonly code = 'SUCURSAL_INACTIVA';

  constructor() {
    super('La sucursal está desactivada');
  }
}

/** HTTP 404. También para un agente de otra sucursal o de otro tenant: no revela que existe. */
export class AgenteNoEncontradoError extends NotFoundError {
  override readonly code = 'AGENTE_NO_ENCONTRADO';

  constructor() {
    super('No existe ese agente');
  }
}
