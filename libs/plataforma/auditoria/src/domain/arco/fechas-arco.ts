const LARGO_FECHA = 10;

/** El día siguiente de una fecha `YYYY-MM-DD`, en calendario (sin zona horaria). */
export function diaSiguiente(fecha: string): string {
  const dia = new Date(`${fecha}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + 1);
  return dia.toISOString().slice(0, LARGO_FECHA);
}

/** Las fechas posteriores a `desde` hasta `hasta` inclusive; vacío si `hasta` no es posterior. */
export function fechasPosterioresHasta(desde: string, hasta: string): string[] {
  const fechas: string[] = [];
  for (let fecha = diaSiguiente(desde); fecha <= hasta; fecha = diaSiguiente(fecha)) fechas.push(fecha);
  return fechas;
}

/** La misma fecha `YYYY-MM-DD` tantos meses atrás, en calendario. */
export function mesesAntes(fecha: string, meses: number): string {
  const dia = new Date(`${fecha}T00:00:00Z`);
  dia.setUTCMonth(dia.getUTCMonth() - meses);
  return dia.toISOString().slice(0, LARGO_FECHA);
}
