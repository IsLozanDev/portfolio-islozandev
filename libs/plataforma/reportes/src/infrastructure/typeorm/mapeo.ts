import { DefinicionReporte } from '../../domain/definicion-reporte.js';
import type { FilaDefinicionReporte } from './entidades.js';

type CamposDeLaDefinicion = Omit<FilaDefinicionReporte, 'activo' | 'actualizadoEn' | 'versionManifiesto'>;

export function definicionDesdeFila(fila: FilaDefinicionReporte): DefinicionReporte {
  return DefinicionReporte.reconstituir({
    codigo: fila.codigo,
    productoCodigo: fila.productoCodigo,
    nombre: fila.nombre,
    descripcion: fila.descripcion,
    vista: fila.vista,
    alcance: fila.alcance,
    permiso: fila.permiso,
    datosPersonales: fila.datosPersonales,
    formatos: fila.formatos,
    filtros: fila.filtros,
    columnas: fila.columnas,
    orden: fila.orden,
  });
}

/** Todo lo que el manifiesto declara, con su huella. */
export function camposDe(definicion: DefinicionReporte): CamposDeLaDefinicion {
  return {
    codigo: definicion.codigo,
    productoCodigo: definicion.productoCodigo,
    nombre: definicion.nombre,
    descripcion: definicion.descripcion,
    vista: definicion.vista,
    alcance: definicion.alcance,
    permiso: definicion.permiso,
    datosPersonales: definicion.datosPersonales,
    formatos: definicion.formatos,
    filtros: definicion.filtros,
    columnas: definicion.columnas,
    orden: definicion.orden,
    huella: definicion.huella,
  };
}
