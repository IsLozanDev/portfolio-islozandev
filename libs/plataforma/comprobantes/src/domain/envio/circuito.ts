import type { ResultadoEnvioAsincrono, ResultadoPse } from '../respuesta-pse.js';

/** Circuito de envío por proveedor y ambiente, compartido por todos los workers (spec 56b, TR-RF-060). */
export const ESTADOS_CIRCUITO = ['CERRADO', 'ABIERTO', 'SEMIABIERTO'] as const;
export type EstadoCircuito = (typeof ESTADOS_CIRCUITO)[number];

/** Umbrales del SRS: la mitad de los envíos con fallo técnico en 5 min abre el circuito 5 min. */
export const VENTANA_CIRCUITO_MIN = 5;
export const APERTURA_CIRCUITO_MIN = 5;
/** Sin mínimo, 1 fallo de 2 envíos abriría el circuito de todos los tenants. El SRS no lo fija. */
export const MINIMO_ENVIOS_CIRCUITO = 10;
export const UMBRAL_FALLOS_CIRCUITO = 0.5;
const MILISEGUNDOS_POR_MINUTO = 60_000;

/** Envíos y fallos técnicos de la ventana. */
export interface ContadoresCircuito {
  envios: number;
  fallos: number;
}

export interface SituacionCircuito {
  estado: EstadoCircuito;
  /** Cuándo se abrió; null si está cerrado. */
  abiertoEn: Date | null;
}

/** Cómo salió el único envío de prueba que deja pasar un circuito SEMIABIERTO. */
export type ResultadoPrueba = 'EXITO' | 'FALLO';

export const SIN_CONTADORES: ContadoresCircuito = { envios: 0, fallos: 0 };

/** Solo el fallo técnico (red, timeout, 5xx) habla de la salud del proveedor: un rechazo es una respuesta sana. */
export function cuentaComoFalloTecnico(resultado: ResultadoPse | ResultadoEnvioAsincrono): boolean {
  return resultado === 'ERROR_TECNICO';
}

function superaElUmbral({ envios, fallos }: ContadoresCircuito): boolean {
  return envios >= MINIMO_ENVIOS_CIRCUITO && fallos / envios >= UMBRAL_FALLOS_CIRCUITO;
}

function aperturaCumplida(abiertoEn: Date | null, ahora: Date): boolean {
  return abiertoEn !== null && ahora.getTime() - abiertoEn.getTime() >= APERTURA_CIRCUITO_MIN * MILISEGUNDOS_POR_MINUTO;
}

/**
 * CERRADO abre si la ventana supera el umbral; ABIERTO pasa a SEMIABIERTO cumplidos los 5 min; SEMIABIERTO espera
 * el resultado de su prueba: la buena cierra y la mala reabre.
 */
export function estadoSiguiente(
  contadores: ContadoresCircuito,
  { estado, abiertoEn }: SituacionCircuito,
  ahora: Date,
  prueba: ResultadoPrueba | null = null,
): EstadoCircuito {
  if (estado === 'CERRADO') return superaElUmbral(contadores) ? 'ABIERTO' : 'CERRADO';
  if (estado === 'ABIERTO') return aperturaCumplida(abiertoEn, ahora) ? 'SEMIABIERTO' : 'ABIERTO';
  if (prueba === null) return 'SEMIABIERTO';
  return prueba === 'EXITO' ? 'CERRADO' : 'ABIERTO';
}
