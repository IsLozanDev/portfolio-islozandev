const ZONA_PERU = 'America/Lima';
const PREFIJO = 'INC';
const DIGITOS_NUMERO = 4;

const ANIO_EN_PERU = new Intl.DateTimeFormat('en-US', { timeZone: ZONA_PERU, year: 'numeric' });

/** El año del código sale de la fecha de registro en hora de Perú: el 31/12 a las 22:00 de Lima sigue siendo ese año. */
export function anioEnPeru(instante: Date): number {
  return Number(ANIO_EN_PERU.format(instante));
}

/** `INC-AAAA-NNNN`: el número es correlativo por año en el tenant (aud.contador_incidente). */
export function codigoIncidente(anio: number, numero: number): string {
  return `${PREFIJO}-${anio}-${String(numero).padStart(DIGITOS_NUMERO, '0')}`;
}
