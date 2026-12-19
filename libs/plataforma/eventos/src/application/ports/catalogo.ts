import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';

/** Una fila de `sync.esquema_evento`. */
export interface EsquemaRegistrado extends DeclaracionEvento {
  registradoEn: Date;
}

export interface FiltroEsquemas {
  tipo?: string;
  productor?: string;
}

/** Donde se publican versiones de esquema: la tabla y la instantánea del repositorio. Solo agrega. */
export interface AlmacenEsquemas {
  listar(): Promise<readonly DeclaracionEvento[]>;
  insertar(declaraciones: readonly DeclaracionEvento[]): Promise<void>;
}

export interface SesionRegistroEsquemas {
  esquemas: AlmacenEsquemas;
}

/** Lectura y escritura de un registro en una sola unidad: o entran todas las versiones nuevas o ninguna. */
export interface RegistroEsquemas {
  transaccion<T>(trabajo: (sesion: SesionRegistroEsquemas) => Promise<T>): Promise<T>;
}

/** `sync.esquema_evento`. Solo inserta: una versión registrada no cambia. */
export interface RepositorioEsquemas extends AlmacenEsquemas {
  /** Por tipo y versión ascendentes. */
  listar(filtro?: FiltroEsquemas): Promise<EsquemaRegistrado[]>;
}

export const PROCESOS_SUSCRIPTORES = ['api', 'worker'] as const;
export type ProcesoSuscriptor = (typeof PROCESOS_SUSCRIPTORES)[number];

/** Un par consumidor y tipo declarado con `@SuscribirEvento`. */
export interface SuscripcionDeclarada {
  tipo: string;
  consumidor: string;
}

export interface SuscripcionRegistrada extends SuscripcionDeclarada {
  proceso: ProcesoSuscriptor;
}

/** `sync.suscripcion_evento`. Cada proceso escribe y borra solo sus filas. */
export interface RepositorioSuscripciones {
  listar(): Promise<SuscripcionRegistrada[]>;
  /** Inserta las suscripciones del proceso; una que ya existía con otro proceso pasa a este. */
  guardar(proceso: ProcesoSuscriptor, suscripciones: readonly SuscripcionDeclarada[]): Promise<void>;
  borrar(proceso: ProcesoSuscriptor, suscripciones: readonly SuscripcionDeclarada[]): Promise<void>;
}

export interface SesionCatalogo {
  esquemas: RepositorioEsquemas;
  suscripciones: RepositorioSuscripciones;
}

/** Transacción propia sin tenant: el catálogo de eventos es global. */
export interface CatalogoEventos {
  transaccion<T>(trabajo: (sesion: SesionCatalogo) => Promise<T>): Promise<T>;
}
