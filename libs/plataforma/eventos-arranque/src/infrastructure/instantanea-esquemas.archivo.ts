import { readFile, writeFile } from 'node:fs/promises';
import { ordenarDeclaraciones, type RegistroEsquemas, type SesionRegistroEsquemas } from '@vitrina/plataforma/eventos';
import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';

/** Desde la raíz del repositorio, que es donde corren los CLI. */
export const RUTA_INSTANTANEA_ESQUEMAS = 'libs/plataforma/eventos-arranque/esquemas-registrados.json';

const SANGRIA_JSON = 2;

export async function leerInstantanea(ruta: string | URL): Promise<DeclaracionEvento[]> {
  return JSON.parse(await readFile(ruta, 'utf8')) as DeclaracionEvento[];
}

/**
 * `esquemas-registrados.json` como destino de `RegistrarEsquemas`: la historia de versiones publicadas que la
 * prueba de contrato compara en CI, donde la base nace vacía (TR-RNF-117). Solo agrega versiones.
 */
export class InstantaneaEsquemasArchivo implements RegistroEsquemas {
  constructor(private readonly ruta: string | URL) {}

  async transaccion<T>(trabajo: (sesion: SesionRegistroEsquemas) => Promise<T>): Promise<T> {
    const publicadas = await leerInstantanea(this.ruta);
    const nuevas: DeclaracionEvento[] = [];
    const resultado = await trabajo({
      esquemas: {
        listar: () => Promise.resolve(publicadas),
        insertar: (declaraciones) => {
          nuevas.push(...declaraciones);
          return Promise.resolve();
        },
      },
    });
    if (nuevas.length > 0) await this.escribir([...publicadas, ...nuevas]);
    return resultado;
  }

  private async escribir(declaraciones: DeclaracionEvento[]): Promise<void> {
    const ordenadas = ordenarDeclaraciones(declaraciones).map(({ tipo, version, productor, publico, esquema }) => ({ tipo, version, productor, publico, esquema }));
    await writeFile(this.ruta, `${JSON.stringify(ordenadas, null, SANGRIA_JSON)}\n`, 'utf8');
  }
}
