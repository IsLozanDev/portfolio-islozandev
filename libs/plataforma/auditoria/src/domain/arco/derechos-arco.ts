/** Derechos de la Ley 29733 que el titular ejerce (TR-RF-088). */
export const DERECHOS_ARCO = ['ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION'] as const;
export type DerechoArco = (typeof DERECHOS_ARCO)[number];

/** En R2 solo registra el responsable de datos: el pedido llega en persona o por correo. El portal es R3. */
export const CANALES_ARCO = ['PRESENCIAL', 'CORREO'] as const;
export type CanalArco = (typeof CANALES_ARCO)[number];

/** Los estados de TR-RF-089. Este spec solo produce REGISTRADA; el 65 recorre los demás. */
export const ESTADOS_ARCO = ['REGISTRADA', 'EN_ATENCION', 'EN_EJECUCION', 'RESPONDIDA', 'IMPROCEDENTE', 'CERRADA'] as const;
export type EstadoArco = (typeof ESTADOS_ARCO)[number];

/** Con el plazo corriendo: son las que alertan y las que cuentan como vencidas. */
export const ESTADOS_ARCO_ABIERTOS: readonly EstadoArco[] = ['REGISTRADA', 'EN_ATENCION', 'EN_EJECUCION'];

/** Porcentaje del plazo en que sale cada alerta a los propietarios (TR-RNF-116). */
export const UMBRALES_ALERTA_ARCO = [50, 80] as const;
export type UmbralAlertaArco = (typeof UMBRALES_ALERTA_ARCO)[number];

/** Los mismos de TIPOS_DOCUMENTO_PERSONA de personas: aud no importa per (PL-10). */
export const TIPOS_DOCUMENTO_TITULAR = ['DNI', 'CE', 'RUC', 'PASAPORTE'] as const;
export type TipoDocumentoTitular = (typeof TIPOS_DOCUMENTO_TITULAR)[number];

/** Los mismos topes que las columnas de aud.solicitud_arco (db/02q_aud_arco.sql). */
export const LONGITUD_MINIMA_DESCRIPCION_ARCO = 10;
export const LONGITUD_MAXIMA_DESCRIPCION_ARCO = 2000;
export const LONGITUD_MAXIMA_NOMBRE_TITULAR = 200;
export const LONGITUD_MAXIMA_CORREO_TITULAR = 254;
export const LONGITUD_MAXIMA_DOCUMENTO_TITULAR = 20;
