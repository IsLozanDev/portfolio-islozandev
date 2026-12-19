import { TipoDeEventoNoEncontradoError } from '../domain/errores.js';
import type { CatalogoEventos, EsquemaRegistrado, FiltroEsquemas, SuscripcionRegistrada } from './ports/catalogo.js';

export interface VersionDeEvento {
  version: number;
  esquema: object;
  registradoEn: Date;
}

/** Un tipo de evento con su historia de versiones y quién lo consume. Productor y público son los de la última versión. */
export interface TipoDeEventoCatalogado {
  tipo: string;
  productor: string;
  publico: boolean;
  /** De la más antigua a la vigente. */
  versiones: VersionDeEvento[];
  consumidores: string[];
}

/** Catálogo de eventos (TR-RF-094): tipos registrados con productor, versiones y consumidores. */
export class ConsultarCatalogoEventos {
  constructor(private readonly catalogo: CatalogoEventos) {}

  /** `tipo` y `productor` filtran por coincidencia exacta. Ordenado por tipo. */
  listar(filtro: FiltroEsquemas = {}): Promise<TipoDeEventoCatalogado[]> {
    return this.catalogo.transaccion(async ({ esquemas, suscripciones }) => agruparPorTipo(await esquemas.listar(filtro), await suscripciones.listar()));
  }

  async detalle(tipo: string): Promise<TipoDeEventoCatalogado> {
    const [encontrado] = await this.listar({ tipo });
    if (!encontrado) throw new TipoDeEventoNoEncontradoError(tipo);
    return encontrado;
  }
}

/** Los esquemas llegan por tipo y versión ascendentes: la última fila de cada tipo es la versión vigente. */
function agruparPorTipo(esquemas: readonly EsquemaRegistrado[], suscripciones: readonly SuscripcionRegistrada[]): TipoDeEventoCatalogado[] {
  const porTipo = new Map<string, TipoDeEventoCatalogado>();
  for (const { tipo, version, esquema, productor, publico, registradoEn } of esquemas) {
    const versiones = [...(porTipo.get(tipo)?.versiones ?? []), { version, esquema, registradoEn }];
    porTipo.set(tipo, { tipo, productor, publico, versiones, consumidores: consumidoresDe(tipo, suscripciones) });
  }
  return [...porTipo.values()];
}

function consumidoresDe(tipo: string, suscripciones: readonly SuscripcionRegistrada[]): string[] {
  return suscripciones
    .filter((suscripcion) => suscripcion.tipo === tipo)
    .map(({ consumidor }) => consumidor)
    .sort();
}
