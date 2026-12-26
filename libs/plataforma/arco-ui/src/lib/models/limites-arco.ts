/** Los mismos topes que valida la API (db/02q_aud_arco.sql y db/02s_aud_arco_atencion.sql). */
export const LONGITUD_MINIMA_DESCRIPCION = 10;
export const LONGITUD_MAXIMA_DESCRIPCION = 2000;
export const LONGITUD_MINIMA_FUNDAMENTO = 20;
export const LONGITUD_MAXIMA_FUNDAMENTO = 2000;
export const LONGITUD_MINIMA_JUSTIFICACION = 20;
export const LONGITUD_MAXIMA_JUSTIFICACION = 2000;
export const LONGITUD_MAXIMA_NOMBRE_TITULAR = 200;
export const LONGITUD_MAXIMA_CORREO_TITULAR = 254;
export const LONGITUD_MAXIMA_DOCUMENTO_TITULAR = 20;

/** Porcentaje del plazo consumido en que el chip pasa a advertencia y a error (TR-RNF-116, TR-CA-220). */
export const PORCENTAJE_ADVERTENCIA_PLAZO = 50;
export const PORCENTAJE_ERROR_PLAZO = 80;
export const PORCENTAJE_TOTAL = 100;

/** Tope de accesos que entrega el aportante AUD (spec 65). */
export const MAXIMO_ACCESOS_AUD = 5000;
