import { readFileSync } from 'node:fs';
import { FONDOS_MARCA } from '../src/domain/bloques/fondo.js';

/** `cms-render` (Angular) no se importa desde el back: se compara la lista leyendo su fuente. */
const FUENTE_RENDER = new URL('../../cms-render/src/lib/models/fondo.ts', import.meta.url);
const DECLARACION_LISTA = /export const FONDOS_MARCA = \[([^\]]*)\] as const;/;

describe('FONDOS_MARCA (84e)', () => {
  it('es la misma lista en cms y en cms-render', () => {
    const declaracion = DECLARACION_LISTA.exec(readFileSync(FUENTE_RENDER, 'utf8'))?.[1] ?? '';
    const listaRender = declaracion.split(',').map((valor) => valor.trim().replace(/'/g, '')).filter(Boolean);

    expect(listaRender).toEqual([...FONDOS_MARCA]);
  });
});
