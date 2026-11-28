/** TR-CA-154: la alerta sale 24 h antes del plazo. La función fe.reintentos_por_alertar (02f) usa el mismo valor. */
export const ANTICIPACION_ALERTA_HORAS = 24;
/** `plat.fe.plazo_envio_dias` por defecto; se verifica contra la norma vigente de SUNAT antes de producción. */
export const PLAZO_ENVIO_DIAS_POR_DEFECTO = 3;
const MILISEGUNDOS_POR_HORA = 3_600_000;
const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Desfase de la zona respecto de UTC en el instante dado, en milisegundos (negativo al oeste). */
function desfaseZona(instante: Date, zona: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instante);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) => Number(partes.find((parte) => parte.type === tipo)?.value);
  const relojLocalComoUtc = Date.UTC(valor('year'), valor('month') - 1, valor('day'), valor('hour'), valor('minute'), valor('second'));
  return relojLocalComoUtc - instante.getTime();
}

/** Fin del día (23:59:59.999 en `zona`) de `fechaEmision + plazoDias`. `fechaEmision` es `YYYY-MM-DD`. */
export function venceEnvioEn(fechaEmision: string, plazoDias: number, zona: string): Date {
  const coincidencia = FECHA_ISO.exec(fechaEmision);
  if (!coincidencia) throw new RangeError(`Fecha de emisión inválida: ${fechaEmision}`);
  const [, anio, mes, dia] = coincidencia.map(Number);
  const medianocheSiguienteUtc = new Date(Date.UTC(anio, mes - 1, dia + plazoDias + 1));
  const medianocheSiguienteLocal = medianocheSiguienteUtc.getTime() - desfaseZona(medianocheSiguienteUtc, zona);
  return new Date(medianocheSiguienteLocal - 1);
}

export function inicioAlerta(venceEn: Date): Date {
  return new Date(venceEn.getTime() - ANTICIPACION_ALERTA_HORAS * MILISEGUNDOS_POR_HORA);
}
