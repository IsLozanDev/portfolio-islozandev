import type { EmpresaConEmisorRespuesta } from '../lib/models/emisor';

const RESUMEN_EMISOR: NonNullable<EmpresaConEmisorRespuesta['emisor']> = {
  estado: 'PRODUCCION',
  proveedor: 'SUNAT',
  ambiente: 'PRODUCCION',
  certificado_vence_en: '2027-06-30T05:00:00.000Z',
  prueba_estado: 'ACEPTADA',
};

/** Las empresas del canvas (artboard FE-RegistroVentas) y una sin emisor, que el panel no ofrece. */
export const EMPRESAS_REGISTRO: EmpresaConEmisorRespuesta[] = [
  { empresa_id: 'e-andina', ruc: '20611122233', razon_social: 'Sazón Andina SAC', emisor: RESUMEN_EMISOR },
  { empresa_id: 'e-sur', ruc: '20622233344', razon_social: 'Sazón Andina Sur SAC', emisor: RESUMEN_EMISOR },
  { empresa_id: 'e-sin-emisor', ruc: '20699988877', razon_social: 'Delivery Norte SAC', emisor: null },
  { empresa_id: 'e-catering', ruc: '20633344455', razon_social: 'Catering Miraflores EIRL', emisor: RESUMEN_EMISOR },
];

export const UNA_EMPRESA_REGISTRO: EmpresaConEmisorRespuesta[] = [EMPRESAS_REGISTRO[0], EMPRESAS_REGISTRO[2]];

export const SIN_EMPRESAS_REGISTRO: EmpresaConEmisorRespuesta[] = [EMPRESAS_REGISTRO[2]];

export function cuerpoErrorBlob(codigo: string): Blob {
  return new Blob([JSON.stringify({ codigo, mensaje: 'x' })], { type: 'application/json' });
}
