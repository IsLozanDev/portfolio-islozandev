import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlmacenCredencial } from '../../src/credencial/almacen-credencial.js';
import { carpetaDatos } from '../../src/credencial/carpeta-datos.js';
import type { Protector } from '../../src/credencial/protector.js';

const PREFIJO = 'cifrado:';

/** Reversible y reconocible: basta para comprobar que nada se guarda sin pasar por el protector. */
export const protectorDePrueba: Protector = {
  cifrar: async (texto) => PREFIJO + Buffer.from(texto).toString('base64'),
  descifrar: async (cifrado) => Buffer.from(cifrado.slice(PREFIJO.length), 'base64').toString(),
};

export async function crearAlmacen(protector = protectorDePrueba): Promise<{ almacen: AlmacenCredencial; ruta: string; borrar(): Promise<void> }> {
  const ruta = await mkdtemp(join(tmpdir(), 'vitrina-edge-'));
  return { almacen: new AlmacenCredencial(carpetaDatos({ VITRINA_EDGE_DATOS: ruta }), protector), ruta, borrar: () => rm(ruta, { recursive: true, force: true }) };
}
