import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { CODIGO_SUNAT_POR_TIPO, ESTADOS_COMPROBANTE, MONEDAS } from '../domain/comprobante/tipo-comprobante.js';
import { AMBIENTES_EMISOR } from '../domain/estado-emisor.js';
import { EVENTOS_FE, VERSION_ESQUEMA_FE } from '../domain/eventos-fe.js';
import { RESULTADOS_REINTENTABLES } from '../domain/reintento/calendario-reintentos.js';
import { VIAS_BAJA } from '../domain/baja/solicitud-baja.js';
import { MAXIMO_ITEMS_POR_RESUMEN } from '../domain/resumen/resumen-diario.js';

// Ajv en modo estricto: sin `format` ni uniones de tipos en `type` (mismo criterio que cfg, org, seg, idn, per y arc).
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const ruc = { type: 'string', pattern: '^(10|15|17|20)[0-9]{9}$' };
const fecha = { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' };
const instante = { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{3})?Z$' };
const codigoProveedor = { type: 'string', minLength: 1, maxLength: 40 };
const nulo = { type: 'null' };
/** El CHECK de fe.comprobante.numero. */
const NUMERO_MAXIMO_COMPROBANTE = 99_999_999;
const cambioEstado = () => objeto({ emisor_id: uuid, empresa_id: uuid, proveedor: codigoProveedor });
const textoONulo = (maximo: number) => ({ anyOf: [{ type: 'string', maxLength: maximo }, nulo] });
const uuidONulo = { anyOf: [uuid, nulo] };
/** Los largos de las columnas de respuesta de 01x. */
const LARGO_MAXIMO_CODIGO_RESPUESTA = 10;
const LARGO_MAXIMO_DESCRIPCION_RESPUESTA = 500;

/** Lo que comparten los eventos del comprobante; `estados` limita el estado que puede traer cada uno. */
function cargaComprobante(estados: readonly string[] = ESTADOS_COMPROBANTE): Record<string, object> {
  return {
    comprobante_id: uuid,
    tipo: { type: 'string', enum: Object.values(CODIGO_SUNAT_POR_TIPO) },
    serie: { type: 'string', pattern: '^[FB][A-Z0-9]{3}$' },
    numero: { type: 'integer', minimum: 1, maximum: NUMERO_MAXIMO_COMPROBANTE },
    total: { type: 'string', pattern: '^[0-9]+\\.[0-9]{2}$' },
    moneda: { type: 'string', enum: [...MONEDAS] },
    estado: { type: 'string', enum: [...estados] },
    origen_producto: { anyOf: [{ type: 'string', minLength: 1, maxLength: 10 }, nulo] },
    origen_id: { anyOf: [{ type: 'string', minLength: 1, maxLength: 100 }, nulo] },
  };
}

const codigoTipoNota = { type: 'string', pattern: '^[0-9]{2}$' };

/** La nota con el comprobante que modifica (spec 54). */
function cargaNota(): Record<string, object> {
  const { comprobante_id, serie, numero, total, moneda, origen_producto, origen_id } = cargaComprobante();
  return {
    comprobante_id,
    tipo: { type: 'string', enum: [CODIGO_SUNAT_POR_TIPO.NOTA_CREDITO, CODIGO_SUNAT_POR_TIPO.NOTA_DEBITO] },
    serie,
    numero,
    total,
    moneda,
    tipo_nota: codigoTipoNota,
    comprobante_origen_id: uuid,
    serie_origen: serie,
    numero_origen: numero,
    origen_producto,
    origen_id,
  };
}

/** El comprobante pendiente a 24 h del plazo (spec 56). */
function cargaEnvioPorVencer(): Record<string, object> {
  const { comprobante_id, tipo, serie, numero } = cargaComprobante();
  return {
    comprobante_id,
    tipo,
    serie,
    numero,
    fecha_emision: fecha,
    vence_envio_en: instante,
    intentos: { type: 'integer', minimum: 1 },
    ultimo_resultado: { type: 'string', enum: [...RESULTADOS_REINTENTABLES] },
  };
}

/** El RC respondido (spec 55): cuántos comprobantes, no cuáles. */
function cargaResumenRespondido(): Record<string, object> {
  return {
    resumen_id: uuid,
    emisor_id: uuid,
    empresa_id: uuid,
    identificador: { type: 'string', pattern: '^RC-[0-9]{8}-[0-9]{1,5}$' },
    fecha_emision: fecha,
    comprobantes: { type: 'integer', minimum: 1, maximum: MAXIMO_ITEMS_POR_RESUMEN },
    codigo_respuesta: textoONulo(LARGO_MAXIMO_CODIGO_RESPUESTA),
    descripcion_respuesta: textoONulo(LARGO_MAXIMO_DESCRIPCION_RESPUESTA),
    cdr_archivo_id: uuidONulo,
  };
}

/** La baja que SUNAT rechazó (spec 55): el RA o RC que la llevaba y el código. */
function cargaBajaRechazada(): Record<string, object> {
  const { comprobante_id, tipo, serie, numero } = cargaComprobante();
  return {
    solicitud_id: uuid,
    comprobante_id,
    tipo,
    serie,
    numero,
    via: { type: 'string', enum: [...VIAS_BAJA] },
    identificador: { type: 'string', pattern: '^R[AC]-[0-9]{8}-[0-9]{1,5}$' },
    codigo_respuesta: textoONulo(LARGO_MAXIMO_CODIGO_RESPUESTA),
    descripcion_respuesta: textoONulo(LARGO_MAXIMO_DESCRIPCION_RESPUESTA),
  };
}

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** `additionalProperties: false` impide que entre el usuario, la clave, el token o la URL del proveedor, o algo del certificado. */
export const DECLARACIONES_FE: readonly DeclaracionEvento[] = [
  declararEventoPlataforma(EVENTOS_FE.emisorConfigurado, VERSION_ESQUEMA_FE, objeto({
    emisor_id: uuid,
    empresa_id: uuid,
    proveedor: codigoProveedor,
    ambiente: { type: 'string', enum: [...AMBIENTES_EMISOR] },
  })),
  declararEventoPlataforma(EVENTOS_FE.certificadoPorVencer, VERSION_ESQUEMA_FE, objeto({
    emisor_id: uuid,
    empresa_id: uuid,
    ruc,
    vence_en: instante,
    dias_restantes: { type: 'integer' },
  })),
  declararEventoPlataforma(EVENTOS_FE.emisorVerificado, VERSION_ESQUEMA_FE, cambioEstado()),
  declararEventoPlataforma(EVENTOS_FE.produccionHabilitada, VERSION_ESQUEMA_FE, cambioEstado()),
  declararEventoPlataforma(EVENTOS_FE.pruebaSolicitada, VERSION_ESQUEMA_FE, objeto({ emisor_id: uuid, numero_prueba: { type: 'integer', minimum: 1 } })),
  // Sin campos del adquirente (TR-RNF-026): additionalProperties: false los rechaza.
  declararEventoPlataforma(EVENTOS_FE.comprobanteEmitido, VERSION_ESQUEMA_FE, objeto(cargaComprobante())),
  declararEventoPlataforma(EVENTOS_FE.comprobanteAceptado, VERSION_ESQUEMA_FE, objeto({
    ...cargaComprobante(['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES']),
    codigo_respuesta: textoONulo(LARGO_MAXIMO_CODIGO_RESPUESTA),
    observaciones: { type: 'array', items: { type: 'string' } },
    xml_archivo_id: uuidONulo,
    cdr_archivo_id: uuidONulo,
  })),
  declararEventoPlataforma(EVENTOS_FE.comprobanteRechazado, VERSION_ESQUEMA_FE, objeto({
    ...cargaComprobante(['RECHAZADO']),
    codigo_respuesta: textoONulo(LARGO_MAXIMO_CODIGO_RESPUESTA),
    descripcion_respuesta: textoONulo(LARGO_MAXIMO_DESCRIPCION_RESPUESTA),
    xml_archivo_id: uuidONulo,
  })),
  // Spec 54: sin campos del adquirente; `tipo` es el de la nota y `tipo_nota`, su código del cat. 09 o 10.
  declararEventoPlataforma(EVENTOS_FE.notaEmitida, VERSION_ESQUEMA_FE, objeto(cargaNota())),
  // Spec 56: sin campos del adquirente; NOT arma el correo solo con esto.
  declararEventoPlataforma(EVENTOS_FE.envioPorVencer, VERSION_ESQUEMA_FE, objeto(cargaEnvioPorVencer())),
  // Spec 55: sin campos del adquirente.
  declararEventoPlataforma(EVENTOS_FE.comprobanteAnulado, VERSION_ESQUEMA_FE, objeto(cargaComprobante(['ANULADO']))),
  declararEventoPlataforma(EVENTOS_FE.resumenAceptado, VERSION_ESQUEMA_FE, objeto(cargaResumenRespondido())),
  declararEventoPlataforma(EVENTOS_FE.resumenRechazado, VERSION_ESQUEMA_FE, objeto(cargaResumenRespondido())),
  declararEventoPlataforma(EVENTOS_FE.bajaRechazada, VERSION_ESQUEMA_FE, objeto(cargaBajaRechazada())),
  declararEventoPlataforma(EVENTOS_FE.bajaSolicitada, VERSION_ESQUEMA_FE, objeto({
    solicitud_id: uuid,
    comprobante_id: uuid,
    via: { type: 'string', enum: [...VIAS_BAJA] },
    comunicacion_baja_id: uuidONulo,
  })),
];

export function registrarEsquemasFe(validador: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validador, DECLARACIONES_FE);
}
