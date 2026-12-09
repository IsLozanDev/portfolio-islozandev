/** Spec 28b: sin este permiso el formulario de empresa no prellena la razón social. */
export const PERMISO_CONSULTAR_IDENTIDAD = 'plat.identidad.consultar';

/** SUNAT marca con «-» el dato que no tiene; un ubigeo es de 6 dígitos. */
const SIN_DATO_SUNAT = '-';
const FORMATO_UBIGEO = /^\d{6}$/;

/** Respuesta RUC de `GET /v1/identidad/RUC/:ruc` (spec 28), solo los campos que usa el formulario. */
export interface RucPadronRespuesta {
  razon_social: string;
  estado: string;
  condicion: string;
  direccion_fiscal?: string;
  ubigeo?: string;
  apto_factura: boolean;
  motivo_no_apto?: string;
}

export interface DatosPadronRuc {
  razonSocial: string;
  estado: string;
  condicion: string;
  /** null si SUNAT no la tiene. */
  direccionFiscal: string | null;
  /** null si SUNAT no lo tiene o no es un código de distrito. */
  ubigeo: string | null;
  /** TR-RN-019: ACTIVO y HABIDO. */
  aptoFactura: boolean;
  motivoNoApto: string | null;
}

export function aDatosPadronRuc(respuesta: RucPadronRespuesta): DatosPadronRuc {
  const direccionFiscal = respuesta.direccion_fiscal?.trim() ?? '';
  const ubigeo = respuesta.ubigeo?.trim() ?? '';
  return {
    razonSocial: respuesta.razon_social,
    estado: respuesta.estado,
    condicion: respuesta.condicion,
    direccionFiscal: direccionFiscal === '' || direccionFiscal === SIN_DATO_SUNAT ? null : direccionFiscal,
    ubigeo: FORMATO_UBIGEO.test(ubigeo) ? ubigeo : null,
    aptoFactura: respuesta.apto_factura,
    motivoNoApto: respuesta.motivo_no_apto ?? null,
  };
}
