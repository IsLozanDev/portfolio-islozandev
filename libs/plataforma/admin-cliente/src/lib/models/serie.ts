/** Repetidos de `libs/plataforma/correlativos` (type:backend, no importable, TR-RNF-024). */
export const TIPOS_COMPROBANTE = ['BOLETA', 'FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO'] as const;
export const TIPOS_OTROS = ['TICKET', 'KARDEX', 'EXPEDIENTE', 'HC', 'ESCRITURA'] as const;
/** Los crea el producto, uno por sucursal: el formulario de alta no los ofrece. */
export const TIPOS_INTERNOS = ['PEDIDO', 'ORDEN_COMPRA'] as const;
export type TipoSerie = (typeof TIPOS_COMPROBANTE)[number] | (typeof TIPOS_OTROS)[number] | (typeof TIPOS_INTERNOS)[number];
export const TIPOS_SERIE: readonly TipoSerie[] = [...TIPOS_COMPROBANTE, ...TIPOS_OTROS, ...TIPOS_INTERNOS];
export type GrupoSerie = 'COMPROBANTES' | 'OTROS';
export const GRUPOS_SERIE: readonly GrupoSerie[] = ['COMPROBANTES', 'OTROS'];
export const REINICIOS_SERIE = ['NUNCA', 'ANUAL', 'DIARIO'] as const;
export type ReinicioSerie = (typeof REINICIOS_SERIE)[number];

export const DIGITOS_COMPROBANTE = 8;
export const DIGITOS_POR_DEFECTO = 8;
export const DIGITOS_MINIMOS = 1;
export const DIGITOS_MAXIMOS = 10;

/** Fila de `GET /v1/seq/series` tal cual (spec 10 y 60). */
export interface FilaSerieRespuesta {
  id: string;
  empresa_id: string;
  empresa_nombre: string;
  sucursal_id: string | null;
  sucursal_nombre: string | null;
  unidad_id: string | null;
  unidad_nombre: string | null;
  tipo: TipoSerie;
  serie: string;
  digitos: number;
  reinicio: ReinicioSerie;
  ultimo_numero: number;
  periodo: string | null;
  activa: boolean;
  siguiente_formateado: string;
}

/** `GET /v1/seq/series/:id` y respuesta del `POST`. */
export interface FilaDetalleSerieRespuesta extends FilaSerieRespuesta {
  creado_por: string;
  creado_en: string;
  modificado_por: string;
  modificado_en: string;
}

/** `PUT /v1/seq/series/:id/estado`. */
export interface EstadoSerieRespuesta {
  id: string;
  activa: boolean;
  modificado_en: string;
  cambiado: boolean;
}

export interface Serie {
  id: string;
  empresaId: string;
  empresaNombre: string;
  sucursalId: string | null;
  sucursalNombre: string | null;
  unidadId: string | null;
  unidadNombre: string | null;
  tipo: TipoSerie;
  serie: string;
  digitos: number;
  reinicio: ReinicioSerie;
  ultimoNumero: number;
  periodo: string | null;
  activa: boolean;
  siguienteFormateado: string;
}

export interface DetalleSerie extends Serie {
  creadoPor: string;
  creadoEn: string;
  modificadoPor: string;
  modificadoEn: string;
}

/** `cambiado: false` si ya estaba en ese estado: otra persona lo cambió antes. */
export interface EstadoSerie {
  id: string;
  activa: boolean;
  modificadoEn: string;
  cambiado: boolean;
}

export interface FiltroSeries {
  empresaId?: string;
  sucursalId?: string;
  tipo?: TipoSerie;
  activa?: boolean;
}

export interface NuevaSerie {
  empresaId: string;
  sucursalId: string | null;
  unidadId: string | null;
  tipo: TipoSerie;
  serie: string;
  digitos: number;
  reinicio: ReinicioSerie;
  ultimoNumero: number;
}

export function filaASerie(respuesta: FilaSerieRespuesta): Serie {
  return {
    id: respuesta.id,
    empresaId: respuesta.empresa_id,
    empresaNombre: respuesta.empresa_nombre,
    sucursalId: respuesta.sucursal_id,
    sucursalNombre: respuesta.sucursal_nombre,
    unidadId: respuesta.unidad_id,
    unidadNombre: respuesta.unidad_nombre,
    tipo: respuesta.tipo,
    serie: respuesta.serie,
    digitos: respuesta.digitos,
    reinicio: respuesta.reinicio,
    ultimoNumero: respuesta.ultimo_numero,
    periodo: respuesta.periodo,
    activa: respuesta.activa,
    siguienteFormateado: respuesta.siguiente_formateado,
  };
}

export function filaADetalleSerie(respuesta: FilaDetalleSerieRespuesta): DetalleSerie {
  return {
    ...filaASerie(respuesta),
    creadoPor: respuesta.creado_por,
    creadoEn: respuesta.creado_en,
    modificadoPor: respuesta.modificado_por,
    modificadoEn: respuesta.modificado_en,
  };
}

export function filaAEstadoSerie(respuesta: EstadoSerieRespuesta): EstadoSerie {
  return { id: respuesta.id, activa: respuesta.activa, modificadoEn: respuesta.modificado_en, cambiado: respuesta.cambiado };
}

export function cuerpoNuevaSerie(nueva: NuevaSerie) {
  return {
    empresa_id: nueva.empresaId,
    sucursal_id: nueva.sucursalId,
    unidad_id: nueva.unidadId,
    tipo: nueva.tipo,
    serie: nueva.serie,
    digitos: nueva.digitos,
    reinicio: nueva.reinicio,
    ultimo_numero: nueva.ultimoNumero,
  };
}
