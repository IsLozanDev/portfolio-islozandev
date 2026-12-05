import { inject, Injectable } from '@angular/core';
import { AvisosService } from '@vitrina/shared/ui';
import { aErrorAdmin, CODIGO_ACTOR_SIN_ALCANCE, type ErrorAdmin } from '../models/error-admin';
import { ETIQUETAS_NIVEL_PARAMETRO, ETIQUETAS_ORIGEN_PARAMETRO, MENSAJES_PANEL_PARAMETRO, MENSAJES_RESTABLECER_PARAMETRO } from '../models/mensajes-parametros';
import type { DefinicionParametro, NivelParametro } from '../models/parametro';
import { valorLegible } from '../utils/valor-parametro';
import { ParametrosCliente } from './parametros.cliente';

const CODIGO_VALOR_NO_CONFIGURADO = 'VALOR_NO_CONFIGURADO';

/** `sin-cambios`: se canceló o la API lo rechazó; el aviso ya se mostró. En los otros dos casos el nivel ya no tiene valor. */
export type ResultadoRestablecer = 'restablecido' | 'ya-restablecido' | 'sin-cambios';

/** Confirma y borra el valor de un nivel, y avisa qué hereda ahora (TR-RF-033, TR-CA-086 y TR-CA-087; spec 61). */
@Injectable({ providedIn: 'root' })
export class RestablecerParametroService {
  private readonly parametros = inject(ParametrosCliente);
  private readonly avisos = inject(AvisosService);

  async restablecer(definicion: DefinicionParametro, nivel: NivelParametro): Promise<ResultadoRestablecer> {
    const entidad = nombreDeEntidad(nivel);
    if (!(await this.confirmar(definicion, nivel, entidad))) return 'sin-cambios';
    try {
      const efectivo = await this.parametros.restablecer(definicion.codigo, nivel);
      const valor = valorLegible(definicion.tipo, efectivo.valor);
      this.avisos.toast('exito', MENSAJES_RESTABLECER_PARAMETRO.ahoraUsa(entidad, valor, ETIQUETAS_ORIGEN_PARAMETRO[efectivo.origen]));
      return 'restablecido';
    } catch (error) {
      return this.avisarError(aErrorAdmin(error));
    }
  }

  private async confirmar(definicion: DefinicionParametro, nivel: NivelParametro, entidad: string): Promise<boolean> {
    const valor = valorLegible(definicion.tipo, nivel.valor);
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_RESTABLECER_PARAMETRO.titulo(entidad),
      texto:
        nivel.alcance === 'TENANT'
          ? MENSAJES_RESTABLECER_PARAMETRO.textoTenant(valor)
          : MENSAJES_RESTABLECER_PARAMETRO.texto(valor, ETIQUETAS_NIVEL_PARAMETRO[nivel.alcance], entidad),
      textoConfirmar: MENSAJES_RESTABLECER_PARAMETRO.restablecer,
    });
    return confirmado;
  }

  private avisarError(error: ErrorAdmin): ResultadoRestablecer {
    if (error.codigo === CODIGO_VALOR_NO_CONFIGURADO) {
      this.avisos.toast('info', MENSAJES_RESTABLECER_PARAMETRO.yaRestablecido);
      return 'ya-restablecido';
    }
    this.avisos.toast('error', error.codigo === CODIGO_ACTOR_SIN_ALCANCE ? MENSAJES_RESTABLECER_PARAMETRO.sinAlcance : error.message);
    return 'sin-cambios';
  }
}

/** El nivel tenant llega sin nombre: el contexto de sesión no trae el del tenant. */
export function nombreDeEntidad(nivel: Pick<NivelParametro, 'entidadNombre'>): string {
  return nivel.entidadNombre ?? MENSAJES_PANEL_PARAMETRO.todoElTenant;
}
