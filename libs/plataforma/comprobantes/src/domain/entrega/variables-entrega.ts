import type { Comprobante } from '../comprobante/comprobante.js';
import { fechaImpresa, TITULO_POR_TIPO } from '../representacion/armar-representacion.js';

const LOCALE_PERU = 'es-PE';

/** Las variables de la plantilla base CPE_EMITIDO de TR-NOT (db/02d_not_adjuntos.sql). */
export type VariablesEntrega = Readonly<
  Record<'razon_social_emisor' | 'tipo' | 'serie_numero' | 'total' | 'moneda' | 'fecha_emision' | 'nombre_adquirente', string>
>;

/** «FACTURA ELECTRÓNICA» → «Factura electrónica». */
function enOracion(titulo: string): string {
  const minusculas = titulo.toLocaleLowerCase(LOCALE_PERU);
  return minusculas.charAt(0).toLocaleUpperCase(LOCALE_PERU) + minusculas.slice(1);
}

/** Lo que el correo muestra del comprobante. Solo va a NOT, que renderiza y no lo lleva a logs (TR-RNF-026). */
export function variablesEntrega(comprobante: Comprobante, razonSocialEmisor: string): VariablesEntrega {
  const { tipo, totales, moneda, fechaEmision, adquirente } = comprobante.datos;
  return {
    razon_social_emisor: razonSocialEmisor,
    tipo: enOracion(TITULO_POR_TIPO[tipo]),
    serie_numero: comprobante.numeroFormateado,
    total: totales.total.aTexto(),
    moneda,
    fecha_emision: fechaImpresa(fechaEmision),
    nombre_adquirente: adquirente.nombre,
  };
}
