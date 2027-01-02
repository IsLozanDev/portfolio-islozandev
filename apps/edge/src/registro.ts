export type Datos = Record<string, string | number | boolean>;

/** Log del servicio. Nunca recibe el código, el token ni la llave. */
export interface Registro {
  info(evento: string, datos?: Datos): void;
  aviso(evento: string, datos?: Datos): void;
}

/** Una línea JSON por evento en la salida estándar. El archivo y su rotación los lleva WinSW. */
export function crearRegistro(escribir: (linea: string) => void = (linea) => void process.stdout.write(linea)): Registro {
  const anotar = (nivel: string, evento: string, datos: Datos = {}) =>
    escribir(`${JSON.stringify({ hora: new Date().toISOString(), nivel, evento, ...datos })}\n`);
  return {
    info: (evento, datos) => anotar('info', evento, datos),
    aviso: (evento, datos) => anotar('aviso', evento, datos),
  };
}
