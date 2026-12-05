/** Repetidos de `libs/plataforma/parametros` (type:backend, no importable, TR-RNF-024). */
export type TipoParametro = 'TEXTO' | 'NUMERO' | 'BOOLEANO' | 'JSON';
export type AlcanceParametro = 'TENANT' | 'EMPRESA' | 'SUCURSAL';
export type OrigenValor = AlcanceParametro | 'DEFECTO';
/** Del más general al más específico. */
export const ALCANCES_EN_ORDEN: readonly AlcanceParametro[] = ['TENANT', 'EMPRESA', 'SUCURSAL'];

interface DefinicionRespuesta {
  codigo: string;
  producto_codigo: string;
  descripcion: string;
  tipo: TipoParametro;
  alcance_maximo: AlcanceParametro;
  valor_defecto: unknown;
  esquema: object | null;
  obsoleto: boolean;
  editable: boolean;
}

export interface EfectivoRespuesta {
  valor: unknown;
  origen: OrigenValor;
}

/** Fila de `GET /v1/cfg/parametros` tal cual (spec 09 y 61). */
export interface ParametroRespuesta extends DefinicionRespuesta {
  efectivo: EfectivoRespuesta;
}

interface NivelRespuesta {
  alcance: AlcanceParametro;
  empresa_id: string | null;
  sucursal_id: string | null;
  entidad_nombre: string | null;
  valor: unknown;
  modificado_en: string;
  fuera_de_alcance: boolean;
}

/** `GET /v1/cfg/parametros/:codigo`. `modificado_por` no se mapea: es un UUID y no se muestra. */
export interface DetalleParametroRespuesta {
  definicion: DefinicionRespuesta;
  niveles: NivelRespuesta[];
}

/** `PUT /v1/cfg/parametros/:codigo/valores`. */
export interface ValorFijadoRespuesta {
  cambiado: boolean;
}

/** `DELETE /v1/cfg/parametros/:codigo/valores`. */
export interface RestablecidoRespuesta {
  efectivo: EfectivoRespuesta;
}

export interface ValorEfectivo {
  valor: unknown;
  origen: OrigenValor;
}

export interface Parametro {
  codigo: string;
  productoCodigo: string;
  descripcion: string;
  tipo: TipoParametro;
  alcanceMaximo: AlcanceParametro;
  valorDefecto: unknown;
  esquema: object | null;
  obsoleto: boolean;
  editable: boolean;
  efectivo: ValorEfectivo;
}

export type DefinicionParametro = Omit<Parametro, 'efectivo'>;

/** El nivel de un valor: tenant, una empresa o una sucursal. */
export interface AmbitoNivel {
  alcance: AlcanceParametro;
  empresaId: string | null;
  sucursalId: string | null;
}

export interface NivelParametro extends AmbitoNivel {
  /** `null` en el nivel tenant. */
  entidadNombre: string | null;
  valor: unknown;
  modificadoEn: string;
  /** El back guarda el valor pero lo ignora al resolver: solo se puede restablecer. */
  fueraDeAlcance: boolean;
}

export interface DetalleParametro {
  definicion: DefinicionParametro;
  niveles: NivelParametro[];
}

export interface FiltroParametros {
  producto?: string;
  q?: string;
  obsoletos?: boolean;
}

export interface NuevoValor extends AmbitoNivel {
  valor: unknown;
}

/** `cambiado: false` si el nivel ya tenía ese valor: no se escribió nada. */
export interface ValorFijado {
  cambiado: boolean;
}

function respuestaADefinicion(respuesta: DefinicionRespuesta): DefinicionParametro {
  return {
    codigo: respuesta.codigo,
    productoCodigo: respuesta.producto_codigo,
    descripcion: respuesta.descripcion,
    tipo: respuesta.tipo,
    alcanceMaximo: respuesta.alcance_maximo,
    valorDefecto: respuesta.valor_defecto,
    esquema: respuesta.esquema,
    obsoleto: respuesta.obsoleto,
    editable: respuesta.editable,
  };
}

export function respuestaAEfectivo(respuesta: EfectivoRespuesta): ValorEfectivo {
  return { valor: respuesta.valor, origen: respuesta.origen };
}

export function respuestaAParametro(respuesta: ParametroRespuesta): Parametro {
  return { ...respuestaADefinicion(respuesta), efectivo: respuestaAEfectivo(respuesta.efectivo) };
}

function respuestaANivel(respuesta: NivelRespuesta): NivelParametro {
  return {
    alcance: respuesta.alcance,
    empresaId: respuesta.empresa_id,
    sucursalId: respuesta.sucursal_id,
    entidadNombre: respuesta.entidad_nombre,
    valor: respuesta.valor,
    modificadoEn: respuesta.modificado_en,
    fueraDeAlcance: respuesta.fuera_de_alcance,
  };
}

export function respuestaADetalleParametro(respuesta: DetalleParametroRespuesta): DetalleParametro {
  return { definicion: respuestaADefinicion(respuesta.definicion), niveles: respuesta.niveles.map(respuestaANivel) };
}

/** El back no admite `null` en `empresa_id` ni `sucursal_id`: el que no aplica no se envía. */
export function cuerpoNuevoValor(nuevo: NuevoValor) {
  return {
    alcance: nuevo.alcance,
    ...(nuevo.empresaId ? { empresa_id: nuevo.empresaId } : {}),
    ...(nuevo.sucursalId ? { sucursal_id: nuevo.sucursalId } : {}),
    valor: nuevo.valor,
  };
}
