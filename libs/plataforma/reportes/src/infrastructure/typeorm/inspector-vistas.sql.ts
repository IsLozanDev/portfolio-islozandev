import type { DataSource } from 'typeorm';
import type { InspectorVistas } from '../../application/ports/inspector-vistas.js';
import type { EstructuraVista } from '../../domain/estructura-vista.js';

interface FilaEstructura {
  security_invoker: boolean;
  columnas: string[];
}

// SQL crudo: information_schema.columns y pg_class.reloptions son catálogo del sistema, que el ORM no expresa
// (spec 80). security_invoker acepta true, on, yes o 1 al crear la vista.
const ESTRUCTURA_VISTA = `
  SELECT EXISTS (SELECT 1 FROM unnest(c.reloptions) AS opcion
                  WHERE lower(opcion) IN ('security_invoker=true', 'security_invoker=on', 'security_invoker=yes', 'security_invoker=1'))
           AS security_invoker,
         ARRAY(SELECT columna.column_name::text FROM information_schema.columns columna
                WHERE columna.table_schema = n.nspname AND columna.table_name = c.relname
                ORDER BY columna.ordinal_position) AS columnas
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind = 'v'`;

/** Con la conexión del CLI del manifiesto, fuera de toda transacción de tenant. */
export class InspectorVistasSql implements InspectorVistas {
  constructor(private readonly dataSource: DataSource) {}

  async estructuraDe(vista: string): Promise<EstructuraVista | null> {
    const [esquema, nombre] = vista.split('.');
    const [fila] = (await this.dataSource.query(ESTRUCTURA_VISTA, [esquema, nombre])) as FilaEstructura[];
    return fila ? { columnas: fila.columnas, securityInvoker: fila.security_invoker } : null;
  }
}
