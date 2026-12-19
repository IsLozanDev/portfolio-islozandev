import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { CatalogoEventos, EsquemaRegistrado, FiltroEsquemas, ProcesoSuscriptor, SesionCatalogo, SuscripcionDeclarada, SuscripcionRegistrada } from '../../src/application/ports/catalogo.js';
import { ordenarDeclaraciones } from '../../src/domain/registro-esquemas.js';

const REGISTRADO_EN = new Date('2026-12-18T15:00:00.000Z');
const texto = { type: 'string' };

export const objeto = (properties: Record<string, object>, required: string[] = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });

export function declarar(tipo: string, version: number, esquema: object, cambios: Partial<DeclaracionEvento> = {}): DeclaracionEvento {
  return { tipo, version, esquema, productor: 'PSI', publico: false, ...cambios };
}

/** `cita.creada` de TR-CA-231 y TR-CA-232. */
export const CITA_V1 = declarar('cita.creada', 1, objeto({ fecha_hora: texto, profesional_id: texto }));
export const CITA_V2 = declarar('cita.creada', 2, objeto({ fecha_hora: texto, profesional_id: texto, modalidad: texto }, ['fecha_hora', 'profesional_id']));
export const CITA_V3_SIN_PROFESIONAL = declarar('cita.creada', 3, objeto({ fecha_hora: texto, modalidad: texto }, ['fecha_hora']));

/** Las dos tablas del catálogo en memoria. Una transacción que falla no deja nada escrito, como en la base. */
export class CatalogoEnMemoria implements CatalogoEventos {
  esquemas: EsquemaRegistrado[] = [];
  suscripciones: SuscripcionRegistrada[] = [];

  async transaccion<T>(trabajo: (sesion: SesionCatalogo) => Promise<T>): Promise<T> {
    const respaldo = { esquemas: [...this.esquemas], suscripciones: [...this.suscripciones] };
    try {
      return await trabajo(this.sesion());
    } catch (error) {
      Object.assign(this, respaldo);
      throw error;
    }
  }

  private sesion(): SesionCatalogo {
    return {
      esquemas: {
        listar: ({ tipo, productor }: FiltroEsquemas = {}) =>
          Promise.resolve(ordenarDeclaraciones(this.esquemas).filter((esquema) => (!tipo || esquema.tipo === tipo) && (!productor || esquema.productor === productor))),
        insertar: (declaraciones) => {
          this.esquemas.push(...declaraciones.map((declaracion) => ({ ...declaracion, registradoEn: REGISTRADO_EN })));
          return Promise.resolve();
        },
      },
      suscripciones: {
        listar: () => Promise.resolve([...this.suscripciones]),
        guardar: (proceso, suscripciones) => {
          this.suscripciones = [...this.sin(suscripciones), ...suscripciones.map((suscripcion) => ({ ...suscripcion, proceso }))];
          return Promise.resolve();
        },
        borrar: (proceso, suscripciones) => {
          this.suscripciones = this.sin(suscripciones, proceso);
          return Promise.resolve();
        },
      },
    };
  }

  private sin(retiradas: readonly SuscripcionDeclarada[], proceso?: ProcesoSuscriptor): SuscripcionRegistrada[] {
    const esRetirada = (registrada: SuscripcionRegistrada) =>
      (!proceso || registrada.proceso === proceso) && retiradas.some(({ tipo, consumidor }) => tipo === registrada.tipo && consumidor === registrada.consumidor);
    return this.suscripciones.filter((registrada) => !esRetirada(registrada));
  }
}
