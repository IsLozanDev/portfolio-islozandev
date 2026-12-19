/** Código de producto de la plataforma en el manifiesto: productor de los eventos de las libs TR. */
export const PRODUCTOR_PLATAFORMA = 'PLAT';

/** Un tipo de evento en una versión de su esquema, como se registra en `sync.esquema_evento` (TR-RF-094). */
export interface DeclaracionEvento {
  readonly tipo: string;
  readonly version: number;
  /** JSON Schema del payload. */
  readonly esquema: object;
  /** Código del producto que lo publica. */
  readonly productor: string;
  /** Visible para integraciones externas (TR-INT). */
  readonly publico: boolean;
}

/** Destino de las declaraciones: el validador en memoria de kernel-infra lo cumple. */
export interface RegistroDeEsquemas {
  register(tipo: string, version: number, esquema: object): void;
}

/** Evento interno de una lib de plataforma: lo publica PLAT y no se expone a integraciones. */
export function declararEventoPlataforma(tipo: string, version: number, esquema: object): DeclaracionEvento {
  return { tipo, version, esquema, productor: PRODUCTOR_PLATAFORMA, publico: false };
}

export function registrarDeclaraciones(registro: RegistroDeEsquemas, declaraciones: readonly DeclaracionEvento[]): void {
  for (const { tipo, version, esquema } of declaraciones) registro.register(tipo, version, esquema);
}
