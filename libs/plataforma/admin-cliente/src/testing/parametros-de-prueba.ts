import type { DetalleParametro, DetalleParametroRespuesta, Parametro, ParametroRespuesta } from '../lib/models/parametro';

export const CODIGO_SABADO_HABIL = 'plat.calendario.sabado_habil';
export const CODIGO_DIAS_AVISO = 'plat.fe.dias_aviso_certificado';
export const CODIGO_DIAS_GRACIA = 'plat.suscripcion.dias_gracia';
export const SUCURSAL_CAYMA = 's-cayma';
export const EMPRESA_SABORES = 'e-sabores';

/** Fila de `GET /v1/cfg/parametros` del sábado hábil, fijado en la sucursal de la sesión. */
export const RESPUESTA_SABADO_HABIL: ParametroRespuesta = {
  codigo: CODIGO_SABADO_HABIL,
  producto_codigo: 'PLAT',
  descripcion: 'El sábado cuenta como día hábil',
  tipo: 'BOOLEANO',
  alcance_maximo: 'SUCURSAL',
  valor_defecto: true,
  esquema: null,
  obsoleto: false,
  editable: true,
  efectivo: { valor: true, origen: 'SUCURSAL' },
};

export const SABADO_HABIL: Parametro = {
  codigo: CODIGO_SABADO_HABIL,
  productoCodigo: 'PLAT',
  descripcion: 'El sábado cuenta como día hábil',
  tipo: 'BOOLEANO',
  alcanceMaximo: 'SUCURSAL',
  valorDefecto: true,
  esquema: null,
  obsoleto: false,
  editable: true,
  efectivo: { valor: true, origen: 'SUCURSAL' },
};

/** Entero de 1 a 90 que se configura hasta el tenant. */
export const DIAS_AVISO: Parametro = {
  codigo: CODIGO_DIAS_AVISO,
  productoCodigo: 'PLAT',
  descripcion: 'Días antes del vencimiento del certificado digital en que se avisa',
  tipo: 'NUMERO',
  alcanceMaximo: 'TENANT',
  valorDefecto: 30,
  esquema: { type: 'integer', minimum: 1, maximum: 90 },
  obsoleto: false,
  editable: true,
  efectivo: { valor: 30, origen: 'DEFECTO' },
};

/** Lo fija la plataforma: solo vale el defecto. */
export const DIAS_GRACIA: Parametro = {
  codigo: CODIGO_DIAS_GRACIA,
  productoCodigo: 'PLAT',
  descripcion: 'Días tras el vencimiento antes de suspender el tenant',
  tipo: 'NUMERO',
  alcanceMaximo: 'TENANT',
  valorDefecto: 5,
  esquema: null,
  obsoleto: false,
  editable: false,
  efectivo: { valor: 5, origen: 'DEFECTO' },
};

const MODIFICADO_EN = '2026-11-28T15:00:00.000Z';

/** `GET /v1/cfg/parametros/:codigo` del sábado hábil: «No» en el tenant y «Sí» en Cayma. */
export const RESPUESTA_DETALLE_SABADO_HABIL: DetalleParametroRespuesta = {
  definicion: {
    codigo: CODIGO_SABADO_HABIL,
    producto_codigo: 'PLAT',
    descripcion: 'El sábado cuenta como día hábil',
    tipo: 'BOOLEANO',
    alcance_maximo: 'SUCURSAL',
    valor_defecto: true,
    esquema: null,
    obsoleto: false,
    editable: true,
  },
  niveles: [
    { alcance: 'TENANT', empresa_id: null, sucursal_id: null, entidad_nombre: null, valor: false, modificado_en: MODIFICADO_EN, fuera_de_alcance: false },
    { alcance: 'SUCURSAL', empresa_id: null, sucursal_id: SUCURSAL_CAYMA, entidad_nombre: 'Cayma', valor: true, modificado_en: MODIFICADO_EN, fuera_de_alcance: false },
  ],
};

export const DETALLE_SABADO_HABIL: DetalleParametro = {
  definicion: {
    codigo: CODIGO_SABADO_HABIL,
    productoCodigo: 'PLAT',
    descripcion: 'El sábado cuenta como día hábil',
    tipo: 'BOOLEANO',
    alcanceMaximo: 'SUCURSAL',
    valorDefecto: true,
    esquema: null,
    obsoleto: false,
    editable: true,
  },
  niveles: [
    { alcance: 'TENANT', empresaId: null, sucursalId: null, entidadNombre: null, valor: false, modificadoEn: MODIFICADO_EN, fueraDeAlcance: false },
    { alcance: 'SUCURSAL', empresaId: null, sucursalId: SUCURSAL_CAYMA, entidadNombre: 'Cayma', valor: true, modificadoEn: MODIFICADO_EN, fueraDeAlcance: false },
  ],
};
