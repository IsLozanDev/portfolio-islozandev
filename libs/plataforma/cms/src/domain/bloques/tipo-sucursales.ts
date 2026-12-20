import type { TipoBloque } from './tipo-bloque.js';
import { objeto, textoOpcional } from './fragmentos-esquema.js';

/** Ejemplo de tipo dinámico de la plataforma: las sucursales se leen al renderizar (85); aquí solo su configuración. */
export const TIPO_BLOQUE_SUCURSALES: TipoBloque = {
  codigo: 'plat.sucursales',
  nombre: 'Sucursales',
  dinamico: true,
  esquema: objeto(
    {
      titulo: { ...textoOpcional(120), title: 'Título' },
      mostrar_telefono: { type: 'boolean', title: 'Mostrar teléfono' },
      mostrar_mapa: { type: 'boolean', title: 'Mostrar mapa' },
    },
    ['mostrar_telefono', 'mostrar_mapa'],
  ),
  archivosDe: () => [],
};
