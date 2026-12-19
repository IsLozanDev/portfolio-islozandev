import type { TipoDeEventoCatalogado, VersionDeEvento } from '@vitrina/plataforma/eventos';
import { z } from 'zod';

export { FallidosFiltro as CatalogoFiltro, validar } from './fallidos.http.js';

/** `sync.esquema_evento`: `event_type varchar(120)` y `productor varchar(40)`. */
const LONGITUD_MAXIMA_TIPO = 120;
const LONGITUD_MAXIMA_PRODUCTOR = 40;

export const EsquemaTipo = z.string().min(1).max(LONGITUD_MAXIMA_TIPO);
export const EsquemaConsulta = z.object({
  tipo: EsquemaTipo.optional(),
  productor: z.string().min(1).max(LONGITUD_MAXIMA_PRODUCTOR).optional(),
});

export interface VersionJson {
  schema_version: number;
  registrado_en: string;
}

export interface VersionConEsquemaJson extends VersionJson {
  esquema: object;
}

export interface TipoDeEventoJson<V extends VersionJson> {
  tipo: string;
  productor: string;
  publico: boolean;
  versiones: V[];
  consumidores: string[];
}

/** La lista no lleva los esquemas: se piden por tipo. */
export function tipoDto(tipo: TipoDeEventoCatalogado): TipoDeEventoJson<VersionJson> {
  return conVersiones(tipo, versionDto);
}

export function detalleDto(tipo: TipoDeEventoCatalogado): TipoDeEventoJson<VersionConEsquemaJson> {
  return conVersiones(tipo, (version) => ({ ...versionDto(version), esquema: version.esquema }));
}

function conVersiones<V extends VersionJson>({ tipo, productor, publico, versiones, consumidores }: TipoDeEventoCatalogado, aJson: (version: VersionDeEvento) => V): TipoDeEventoJson<V> {
  return { tipo, productor, publico, versiones: versiones.map(aJson), consumidores };
}

function versionDto({ version, registradoEn }: VersionDeEvento): VersionJson {
  return { schema_version: version, registrado_en: registradoEn.toISOString() };
}
