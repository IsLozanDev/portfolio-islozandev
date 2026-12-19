import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { EsquemasRechazadosError } from '../domain/errores.js';
import { claveDeclaracion, DECISIONES_REGISTRO, describirRechazo, esRechazo, planificarRegistro } from '../domain/registro-esquemas.js';
import type { RegistroEsquemas } from './ports/catalogo.js';

export interface RegistrarEsquemasComando {
  declaraciones: readonly DeclaracionEvento[];
  /** Decide y valida sin escribir (`eventos:registrar --verificar`). */
  soloVerificar?: boolean;
}

export interface ResultadoRegistroEsquemas {
  /** `tipo@version` de las versiones nuevas: las que se insertaron, o las que se insertarían al verificar. */
  nuevas: string[];
  sinCambio: number;
  soloVerificado: boolean;
}

/**
 * Vuelca declaraciones a un registro: `sync.esquema_evento` o la instantánea del repositorio (TR-RF-094). Todo o
 * nada: si una sola se rechaza no escribe ninguna.
 * Idempotente: repetirlo con las mismas declaraciones da 0 nuevas (TR-RNF-120).
 */
export class RegistrarEsquemas {
  constructor(private readonly registro: RegistroEsquemas) {}

  ejecutar({ declaraciones, soloVerificar = false }: RegistrarEsquemasComando): Promise<ResultadoRegistroEsquemas> {
    return this.registro.transaccion(async ({ esquemas }) => {
      const plan = planificarRegistro(declaraciones, await esquemas.listar());
      const rechazos = plan.filter(esRechazo);
      if (rechazos.length > 0) throw new EsquemasRechazadosError(rechazos.map(describirRechazo));

      const nuevas = plan.filter(({ decision }) => decision === DECISIONES_REGISTRO.nueva).map(({ declaracion }) => declaracion);
      if (!soloVerificar && nuevas.length > 0) await esquemas.insertar(nuevas);
      return {
        nuevas: nuevas.map(claveDeclaracion),
        sinCambio: plan.length - nuevas.length,
        soloVerificado: soloVerificar,
      };
    });
  }
}
