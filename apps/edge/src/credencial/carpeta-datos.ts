import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { protegerCarpeta } from '../windows/proteger-carpeta.js';

const EMPRESA = 'Vitrina';
const PRODUCTO = 'Edge';
const LOGS = 'logs';
/** Solo para desarrollo y pruebas: otra carpeta, con los permisos que ya tenga. */
const VARIABLE_CARPETA = 'VITRINA_EDGE_DATOS';

export interface CarpetaDatos {
  ruta: string;
  preparar(): Promise<void>;
}

export function carpetaDatos(entorno: NodeJS.ProcessEnv = process.env): CarpetaDatos {
  const otraCarpeta = entorno[VARIABLE_CARPETA];
  if (otraCarpeta) return { ruta: otraCarpeta, preparar: async () => void (await mkdir(otraCarpeta, { recursive: true })) };

  const raiz = join(entorno['ProgramData'] ?? 'C:\\ProgramData', EMPRESA);
  const ruta = join(raiz, PRODUCTO);
  return { ruta, preparar: () => protegerCarpeta(raiz, join(ruta, LOGS)) };
}
