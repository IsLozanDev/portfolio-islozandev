-- 02y · Producto de cada opción del menú (spec SP-03). PostgreSQL 16.
-- Reversible: rollback/02y_seg_menu_por_producto.sql.
-- Con más de un producto en seg, cada frontend necesita solo sus opciones: la aplicación filtra por producto_codigo.
-- CREATE OR REPLACE no cambia el tipo de retorno: hay que borrar la función y crearla.

DROP FUNCTION seg.menu_usuario(uuid, uuid, uuid, uuid);

-- Opciones con al menos un permiso efectivo, más sus ancestros.
CREATE FUNCTION seg.menu_usuario(p_usuario uuid, p_tenant uuid, p_sucursal uuid, p_unidad uuid DEFAULT NULL)
RETURNS TABLE (opcion_id uuid, padre_id uuid, codigo varchar, nombre varchar, ruta varchar, icono varchar, orden smallint,
               producto_codigo varchar)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH RECURSIVE visibles AS (
    SELECT o.id, o.padre_id
      FROM seg.opcion o
      JOIN seg.modulo mo ON mo.id = o.modulo_id AND NOT mo.obsoleto
     WHERE NOT o.obsoleto
       AND EXISTS (SELECT 1 FROM seg.opcion_permiso op
                    JOIN seg.permisos_efectivos(p_usuario, p_tenant, p_sucursal, p_unidad) pe
                      ON pe.permiso_codigo = op.permiso_codigo
                   WHERE op.opcion_id = o.id)
    UNION
    SELECT o.id, o.padre_id
      FROM seg.opcion o
      JOIN visibles v ON v.padre_id = o.id
     WHERE NOT o.obsoleto
  )
  SELECT o.id, o.padre_id, o.codigo, o.nombre, o.ruta, o.icono, o.orden, mo.producto_codigo
    FROM seg.opcion o
    JOIN seg.modulo mo ON mo.id = o.modulo_id
   WHERE o.id IN (SELECT id FROM visibles);
$$;

-- La función recreada nace con los privilegios por defecto: los esquemas de plataforma no se exponen por la Data API (regla 8).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION seg.menu_usuario(uuid, uuid, uuid, uuid) FROM anon, authenticated;
  END IF;
END
$$;
