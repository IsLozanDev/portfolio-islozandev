import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { DataSource, EntityManager, FindOptionsWhere } from 'typeorm';
import type {
  CatalogoEventos,
  EsquemaRegistrado,
  FiltroEsquemas,
  ProcesoSuscriptor,
  RepositorioEsquemas,
  RepositorioSuscripciones,
  SesionCatalogo,
  SuscripcionDeclarada,
  SuscripcionRegistrada,
} from '../../application/ports/catalogo.js';
import { EsquemaEventoEntidad, SuscripcionEventoEntidad, type FilaEsquemaEvento, type FilaSuscripcionEvento } from './entidades.js';

/** Transacción propia sin tenant: `sync.esquema_evento` y `sync.suscripcion_evento` son globales y no tienen RLS. */
export class CatalogoEventosTypeOrm implements CatalogoEventos {
  constructor(private readonly dataSource: DataSource) {}

  transaccion<T>(trabajo: (sesion: SesionCatalogo) => Promise<T>): Promise<T> {
    return this.dataSource.transaction((manager) => trabajo({ esquemas: new EsquemasRepositorioTypeOrm(manager), suscripciones: new SuscripcionesRepositorioTypeOrm(manager) }));
  }
}

class EsquemasRepositorioTypeOrm implements RepositorioEsquemas {
  constructor(private readonly manager: EntityManager) {}

  async listar({ tipo, productor }: FiltroEsquemas = {}): Promise<EsquemaRegistrado[]> {
    const criterio: FindOptionsWhere<FilaEsquemaEvento> = {};
    if (tipo) criterio.eventType = tipo;
    if (productor) criterio.productor = productor;
    const filas = await this.manager.getRepository(EsquemaEventoEntidad).find({ where: criterio, order: { eventType: 'ASC', schemaVersion: 'ASC' } });
    return filas.map(esquemaDesdeFila);
  }

  async insertar(declaraciones: readonly DeclaracionEvento[]): Promise<void> {
    await this.manager.getRepository(EsquemaEventoEntidad).insert(declaraciones.map(filaDesdeDeclaracion));
  }
}

class SuscripcionesRepositorioTypeOrm implements RepositorioSuscripciones {
  constructor(private readonly manager: EntityManager) {}

  async listar(): Promise<SuscripcionRegistrada[]> {
    const filas = await this.manager.getRepository(SuscripcionEventoEntidad).find({ order: { eventType: 'ASC', consumidor: 'ASC' } });
    return filas.map(({ eventType, consumidor, proceso }) => ({ tipo: eventType, consumidor, proceso }));
  }

  async guardar(proceso: ProcesoSuscriptor, suscripciones: readonly SuscripcionDeclarada[]): Promise<void> {
    const filas: FilaSuscripcionEvento[] = suscripciones.map(({ tipo, consumidor }) => ({ eventType: tipo, consumidor, proceso }));
    await this.manager.getRepository(SuscripcionEventoEntidad).upsert(filas, ['eventType', 'consumidor']);
  }

  async borrar(proceso: ProcesoSuscriptor, suscripciones: readonly SuscripcionDeclarada[]): Promise<void> {
    const repositorio = this.manager.getRepository(SuscripcionEventoEntidad);
    for (const { tipo, consumidor } of suscripciones) await repositorio.delete({ eventType: tipo, consumidor, proceso });
  }
}

function esquemaDesdeFila(fila: FilaEsquemaEvento): EsquemaRegistrado {
  return {
    tipo: fila.eventType,
    version: fila.schemaVersion,
    esquema: fila.esquema,
    productor: fila.productor,
    publico: fila.publico,
    registradoEn: fila.registradoEn as Date,
  };
}

function filaDesdeDeclaracion({ tipo, version, esquema, productor, publico }: DeclaracionEvento): FilaEsquemaEvento {
  return { eventType: tipo, schemaVersion: version, esquema, productor, publico };
}
