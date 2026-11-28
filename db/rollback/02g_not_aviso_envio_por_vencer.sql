-- Deja ntf.plantilla como la dejó 02d_not_adjuntos: sin la plantilla base CPE_ENVIO_POR_VENCER (spec 56).
-- Se niega si tiene personalizaciones de un tenant o mensajes: borrarla dejaría referencias colgadas.
-- FORCE ROW LEVEL SECURITY se quita para ver las filas de todos los tenants y borrar la base; se repone al final.
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  base constant uuid := '56000000-0000-0000-0000-000000000001';
BEGIN
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = base)
     OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = base) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de CPE_ENVIO_POR_VENCER: no se revierte 02g_not_aviso_envio_por_vencer con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = base;
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
