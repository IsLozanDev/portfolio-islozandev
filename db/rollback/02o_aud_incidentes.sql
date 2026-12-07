-- Deja aud y ntf.plantilla como los dejó 02n_seg_productos_sitio: sin incidentes de seguridad de datos (spec 63).
-- Se niega si hay incidentes (son registro legal ante la ANPD) o si las plantillas base tienen personalizaciones o
-- mensajes. FORCE ROW LEVEL SECURITY se quita para ver las filas de todos los tenants; las tablas se borran después y
-- ntf.plantilla y ntf.mensaje lo recuperan al final.
ALTER TABLE aud.incidente NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  bases constant uuid[] := ARRAY['63000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-000000000002']::uuid[];
BEGIN
  IF EXISTS (SELECT 1 FROM aud.incidente) THEN
    RAISE EXCEPTION 'Hay incidentes en aud.incidente: no se revierte 02o_aud_incidentes con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = ANY (bases))
     OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = ANY (bases)) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de INCIDENTE_REGISTRADO o INCIDENTE_POR_VENCER: no se revierte 02o_aud_incidentes con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = ANY (bases);
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;

DROP FUNCTION aud.incidentes_por_alertar(timestamptz, integer);
DROP TABLE aud.contador_incidente;
DROP TABLE aud.alerta_incidente;
DROP TABLE aud.incidente_tenant;
DROP TABLE aud.incidente;
DROP FUNCTION aud.vencimiento_notificacion(timestamptz);
-- org_lector es del clúster: se le quita lo que le dio 02o y queda como antes.
REVOKE CREATE ON SCHEMA aud FROM org_lector;
REVOKE USAGE ON SCHEMA aud FROM org_lector;
