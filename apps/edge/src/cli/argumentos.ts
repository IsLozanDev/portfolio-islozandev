import { parseArgs } from 'node:util';
import { ErrorAgente } from '../errores.js';

export const USO = `Uso:
  enrolar --codigo <código> --url <https://api...> [--nombre <equipo>] [--reemplazar]
  ejecutar
  estado`;

export type Comando = { nombre: 'enrolar'; codigo: string; url: string; equipo?: string; reemplazar: boolean } | { nombre: 'ejecutar' } | { nombre: 'estado' };

export function leerComando(argumentos: string[]): Comando {
  const { positionals, values } = leerOpciones(argumentos);
  const [nombre, ...sobrantes] = positionals;
  if (sobrantes.length > 0) throw new ErrorAgente(USO);
  if (nombre === 'ejecutar' || nombre === 'estado') return { nombre };
  if (nombre !== 'enrolar' || !values.codigo || !values.url) throw new ErrorAgente(USO);
  return { nombre, codigo: values.codigo, url: values.url, equipo: values.nombre, reemplazar: values.reemplazar ?? false };
}

function leerOpciones(argumentos: string[]) {
  try {
    return parseArgs({
      args: argumentos,
      allowPositionals: true,
      options: { codigo: { type: 'string' }, url: { type: 'string' }, nombre: { type: 'string' }, reemplazar: { type: 'boolean' } },
    });
  } catch {
    throw new ErrorAgente(USO);
  }
}
