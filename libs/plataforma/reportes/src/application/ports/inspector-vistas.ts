import type { EstructuraVista } from '../../domain/estructura-vista.js';

/** Catálogo de PostgreSQL: columnas de la vista y si tiene security_invoker. null si no existe. */
export interface InspectorVistas {
  estructuraDe(vista: string): Promise<EstructuraVista | null>;
}
