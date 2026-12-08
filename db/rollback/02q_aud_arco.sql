-- Deja aud, arc.categoria y ntf.plantilla como los dejó 02p_fe_monitor: sin solicitudes ARCO (spec 64).
-- Se niega si hay solicitudes (son registro legal ante el titular), si hay documentos de identidad en ARC o si las
-- plantillas base tienen personalizaciones o mensajes. FORCE ROW LEVEL SECURITY se quita para ver las filas de todos
-- los tenants; las tablas se borran después y las demás lo recuperan al final.
-- El GRANT de 02q sobre el esquema aud a org_lector no se quita: aud.incidentes_por_alertar (02o) lo necesita.
ALTER TABLE aud.solicitud_arco NO FORCE ROW LEVEL SECURITY;
ALTER TABLE arc.archivo NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  bases constant uuid[] := ARRAY['64000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-000000000002']::uuid[];
BEGIN
  IF EXISTS (SELECT 1 FROM aud.solicitud_arco) THEN
    RAISE EXCEPTION 'Hay solicitudes en aud.solicitud_arco: no se revierte 02q_aud_arco con ellas'
      USING ERRCODE = 'object_in_use';
  END IF;
  IF EXISTS (SELECT 1 FROM arc.archivo WHERE categoria = 'DOCUMENTO_IDENTIDAD') THEN
    RAISE EXCEPTION 'Hay archivos DOCUMENTO_IDENTIDAD: bórralos (y sus objetos en Storage) antes de revertir 02q_aud_arco'
      USING ERRCODE = 'object_in_use';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = ANY (bases))
     OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = ANY (bases)) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de ARCO_CONSTANCIA o ARCO_POR_VENCER: no se revierte 02q_aud_arco con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = ANY (bases);
  EXECUTE format('GRANT DELETE ON arc.categoria TO %I', current_user);
  DELETE FROM arc.categoria WHERE codigo = 'DOCUMENTO_IDENTIDAD';
  EXECUTE format('REVOKE DELETE ON arc.categoria FROM %I', current_user);
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
ALTER TABLE arc.archivo FORCE ROW LEVEL SECURITY;

DROP FUNCTION aud.arco_por_alertar(date, integer);
DROP TABLE aud.contador_arco;
DROP TABLE aud.alerta_arco;
DROP TABLE aud.solicitud_arco;
