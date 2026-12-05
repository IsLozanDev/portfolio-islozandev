-- Deja ntf.plantilla como la dejó 02g_not_aviso_envio_por_vencer: sin FE_RESUMEN_RECHAZADO ni FE_BAJA_RECHAZADA
-- (spec 55). Se niega si tienen personalizaciones de un tenant o mensajes: borrarlas dejaría referencias colgadas.
-- FORCE ROW LEVEL SECURITY se quita para ver las filas de todos los tenants y borrar las base; se repone al final.
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  bases constant uuid[] := ARRAY['55000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000002']::uuid[];
BEGIN
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = ANY (bases))
     OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = ANY (bases)) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de FE_RESUMEN_RECHAZADO o FE_BAJA_RECHAZADA: no se revierte 02k_not_aviso_resumen_baja con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = ANY (bases);
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
