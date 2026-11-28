import type { ValorFiltros } from '@vitrina/shared/ui';
import { GRUPOS_SERIE, TIPOS_SERIE, type FiltroSeries, type GrupoSerie, type Serie, type TipoSerie } from '../models/serie';
import { grupoDeTipo } from './reglas-serie';

export const ESTADOS_FILTRO_SERIE = ['ACTIVA', 'INACTIVA'] as const;
export type EstadoFiltroSerie = (typeof ESTADOS_FILTRO_SERIE)[number];

/** Claves de `vit-filtros` en la lista de series; `busqueda` es la del componente. */
export const CLAVE_FILTRO_SERIE = { empresa: 'empresa', sucursal: 'sucursal', grupo: 'grupo', tipo: 'tipo', estado: 'estado' } as const;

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

export function filtroDesdeValor(valor: ValorFiltros): FiltroListaSeries {
  return {
    empresaId: valor[CLAVE_FILTRO_SERIE.empresa] ?? null,
    sucursalId: valor[CLAVE_FILTRO_SERIE.sucursal] ?? null,
    grupo: elegido(valor[CLAVE_FILTRO_SERIE.grupo], GRUPOS_SERIE),
    tipo: elegido(valor[CLAVE_FILTRO_SERIE.tipo], TIPOS_SERIE),
    estado: elegido(valor[CLAVE_FILTRO_SERIE.estado], ESTADOS_FILTRO_SERIE),
    texto: valor.busqueda.trim(),
  };
}

/** Lo que `vit-filtros` precarga al recrearse. */
export function valorDeFiltro(filtro: FiltroListaSeries): Record<string, string | null> {
  return {
    [CLAVE_FILTRO_SERIE.empresa]: filtro.empresaId,
    [CLAVE_FILTRO_SERIE.sucursal]: filtro.sucursalId,
    [CLAVE_FILTRO_SERIE.grupo]: filtro.grupo,
    [CLAVE_FILTRO_SERIE.tipo]: filtro.tipo,
    [CLAVE_FILTRO_SERIE.estado]: filtro.estado,
    busqueda: filtro.texto,
  };
}

/** Otra empresa limpia la sucursal; elegir un tipo fija su grupo; otro grupo suelta un tipo que no es suyo. */
export function corregirDependencias(anterior: FiltroListaSeries, nuevo: FiltroListaSeries): FiltroListaSeries {
  const sucursalId = nuevo.empresaId === anterior.empresaId ? nuevo.sucursalId : null;
  if (nuevo.tipo && nuevo.tipo !== anterior.tipo) return { ...nuevo, sucursalId, grupo: grupoDeTipo(nuevo.tipo) };
  if (nuevo.tipo && nuevo.grupo && grupoDeTipo(nuevo.tipo) !== nuevo.grupo) return { ...nuevo, sucursalId, tipo: null };
  return { ...nuevo, sucursalId };
}

export function mismoFiltro(primero: FiltroListaSeries, segundo: FiltroListaSeries): boolean {
  const claves = Object.keys(primero) as (keyof FiltroListaSeries)[];
  return claves.every((clave) => primero[clave] === segundo[clave]);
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

export function hayFiltros(filtro: FiltroListaSeries): boolean {
  return Object.values(valorDeFiltro(filtro)).some((valor) => Boolean(valor));
}

export function filtrarEnCliente(series: readonly Serie[], filtro: FiltroListaSeries): Serie[] {
  const texto = filtro.texto.toUpperCase();
  return series.filter((serie) => (!filtro.grupo || grupoDeTipo(serie.tipo) === filtro.grupo) && serie.serie.includes(texto));
}

function elegido<Valor extends string>(valor: string | null | undefined, permitidos: readonly Valor[]): Valor | null {
  return permitidos.find((permitido) => permitido === valor) ?? null;
}
