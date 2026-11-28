import type { FiltroSeries, GrupoSerie, Serie, TipoSerie } from '../models/serie';
import { grupoDeTipo } from './reglas-serie';

export const ESTADOS_FILTRO_SERIE = ['ACTIVA', 'INACTIVA'] as const;
export type EstadoFiltroSerie = (typeof ESTADOS_FILTRO_SERIE)[number];

/** Empresa, sucursal, tipo y estado van a la API; grupo y texto se aplican en el navegador (spec 60). */
export interface FiltroListaSeries {
  empresaId: string | null;
  sucursalId: string | null;
  grupo: GrupoSerie | null;
  tipo: TipoSerie | null;
  estado: EstadoFiltroSerie | null;
  texto: string;
}

export const FILTRO_SERIES_VACIO: FiltroListaSeries = { empresaId: null, sucursalId: null, grupo: null, tipo: null, estado: null, texto: '' };

/** Otra empresa limpia la sucursal; elegir un tipo fija su grupo; otro grupo suelta un tipo que no es suyo. */
export function aplicarCambio(anterior: FiltroListaSeries, cambios: Partial<FiltroListaSeries>): FiltroListaSeries {
  const nuevo = { ...anterior, ...cambios };
  const sucursalId = nuevo.empresaId === anterior.empresaId ? nuevo.sucursalId : null;
  if (nuevo.tipo && nuevo.tipo !== anterior.tipo) return { ...nuevo, sucursalId, grupo: grupoDeTipo(nuevo.tipo) };
  if (nuevo.tipo && nuevo.grupo && grupoDeTipo(nuevo.tipo) !== nuevo.grupo) return { ...nuevo, sucursalId, tipo: null };
  return { ...nuevo, sucursalId };
}

export function filtroDeApi(filtro: FiltroListaSeries): FiltroSeries {
  return {
    empresaId: filtro.empresaId ?? undefined,
    sucursalId: filtro.sucursalId ?? undefined,
    tipo: filtro.tipo ?? undefined,
    activa: filtro.estado === null ? undefined : filtro.estado === 'ACTIVA',
  };
}

export function cambiaConsultaDeApi(anterior: FiltroListaSeries, nuevo: FiltroListaSeries): boolean {
  return (
    anterior.empresaId !== nuevo.empresaId || anterior.sucursalId !== nuevo.sucursalId || anterior.tipo !== nuevo.tipo || anterior.estado !== nuevo.estado
  );
}

/** La empresa no cuenta: viene elegida por defecto, y sin series en ella se ofrece crear la primera. */
export function hayFiltrosAdemasDeEmpresa({ sucursalId, grupo, tipo, estado, texto }: FiltroListaSeries): boolean {
  return Boolean(sucursalId || grupo || tipo || estado || texto.trim());
}

export function filtrarEnCliente(series: readonly Serie[], filtro: FiltroListaSeries): Serie[] {
  const texto = filtro.texto.trim().toUpperCase();
  return series.filter((serie) => (!filtro.grupo || grupoDeTipo(serie.tipo) === filtro.grupo) && serie.serie.includes(texto));
}
