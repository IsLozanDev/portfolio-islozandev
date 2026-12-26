/** Los mismos de la API (spec 64, Ley 29733). */
export const DERECHOS_ARCO = ['ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION'] as const;
export type DerechoArco = (typeof DERECHOS_ARCO)[number];

export const ETIQUETAS_DERECHO_ARCO: Readonly<Record<DerechoArco, string>> = {
  ACCESO: 'Acceso',
  RECTIFICACION: 'Rectificación',
  CANCELACION: 'Cancelación',
  OPOSICION: 'Oposición',
};

/** Los que se marcan ejecutados desde esta pantalla; la cancelación tiene su propio flujo (specs 68 y 68b). */
export const DERECHOS_CON_EJECUCION_MANUAL: readonly DerechoArco[] = ['RECTIFICACION', 'OPOSICION'];

/** En R2 el pedido llega en persona o por correo; el portal del titular es R3. */
export const CANALES_ARCO = ['PRESENCIAL', 'CORREO'] as const;
export type CanalArco = (typeof CANALES_ARCO)[number];

export const ETIQUETAS_CANAL_ARCO: Readonly<Record<CanalArco, string>> = {
  PRESENCIAL: 'Presencial',
  CORREO: 'Correo',
};

export const DECISIONES_ARCO = ['PROCEDE', 'PROCEDE_PARCIAL', 'IMPROCEDENTE'] as const;
export type DecisionArco = (typeof DECISIONES_ARCO)[number];

export const ETIQUETAS_DECISION_ARCO: Readonly<Record<DecisionArco, string>> = {
  PROCEDE: 'Procede',
  PROCEDE_PARCIAL: 'Procede en parte',
  IMPROCEDENTE: 'Improcedente',
};

/** Las que dejan ejecutar una cancelación (spec 68). */
export const DECISIONES_PROCEDENTES: readonly DecisionArco[] = ['PROCEDE', 'PROCEDE_PARCIAL'];

/** Con un aporte en ERROR la API no deja responder un PROCEDE: se ofrecen solo estas. */
export const DECISIONES_CON_APORTE_EN_ERROR: readonly DecisionArco[] = ['PROCEDE_PARCIAL', 'IMPROCEDENTE'];

export const TIPOS_DOCUMENTO_TITULAR = ['DNI', 'CE', 'RUC', 'PASAPORTE'] as const;
export type TipoDocumentoTitular = (typeof TIPOS_DOCUMENTO_TITULAR)[number];

export const ETIQUETAS_TIPO_DOCUMENTO: Readonly<Record<TipoDocumentoTitular, string>> = {
  DNI: 'DNI',
  CE: 'Carné de extranjería',
  RUC: 'RUC',
  PASAPORTE: 'Pasaporte',
};
