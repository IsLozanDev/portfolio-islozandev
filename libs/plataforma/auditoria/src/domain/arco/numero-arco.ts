const PREFIJO = 'ARCO';
const DIGITOS_NUMERO = 5;
const ZONA_PERU = 'America/Lima';

/** en-CA formatea como `YYYY-MM-DD`. */
const FECHA_EN_PERU = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_PERU, year: 'numeric', month: '2-digit', day: '2-digit' });

/** `ARCO-AAAA-NNNNN`: el número es correlativo por año en el tenant (aud.contador_arco). */
export function numeroArco(anio: number, numero: number): string {
  return `${PREFIJO}-${anio}-${String(numero).padStart(DIGITOS_NUMERO, '0')}`;
}

/** La fecha de calendario `YYYY-MM-DD` de un instante en hora de Perú: los plazos ARCO se cuentan en días. */
export function fechaEnPeru(instante: Date): string {
  return FECHA_EN_PERU.format(instante);
}
