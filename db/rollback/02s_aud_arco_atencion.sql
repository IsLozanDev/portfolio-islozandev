-- Deja aud, arc.categoria y ntf.plantilla como los dejó 02r_fe_tipo_cambio: sin la atención de solicitudes ARCO (spec 65).
-- Se niega si hay solicitudes con decisión, prórroga o aportes (son registro legal ante el titular), si hay compilados en ARC o
-- si las plantillas base tienen personalizaciones o mensajes. FORCE ROW LEVEL SECURITY se quita para ver las filas de
-- todos los tenants y se repone al final; aud.aporte_arco se borra.
ALTER TABLE aud.solicitud_arco NO FORCE ROW LEVEL SECURITY;
ALTER TABLE aud.aporte_arco NO FORCE ROW LEVEL SECURITY;
ALTER TABLE arc.archivo NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  bases constant uuid[] := ARRAY['65000000-0000-0000-0000-000000000001', '65000000-0000-0000-0000-000000000002',
                                 '65000000-0000-0000-0000-000000000003']::uuid[];
BEGIN
  IF EXISTS (SELECT 1 FROM aud.solicitud_arco WHERE decision IS NOT NULL OR prorrogada) OR EXISTS (SELECT 1 FROM aud.aporte_arco) THEN
    RAISE EXCEPTION 'Hay solicitudes ARCO con decisión, prórroga o aportes: no se revierte 02s_aud_arco_atencion con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  IF EXISTS (SELECT 1 FROM arc.archivo WHERE categoria = 'COMPILADO_ARCO') THEN
    RAISE EXCEPTION 'Hay archivos COMPILADO_ARCO: bórralos (y sus objetos en Storage) antes de revertir 02s_aud_arco_atencion'
      USING ERRCODE = 'object_in_use';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = ANY (bases))
     OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = ANY (bases)) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de ARCO_RESPUESTA, ARCO_IMPROCEDENTE o ARCO_PRORROGA: no se revierte 02s_aud_arco_atencion con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = ANY (bases);
  EXECUTE format('GRANT DELETE ON arc.categoria TO %I', current_user);
  DELETE FROM arc.categoria WHERE codigo = 'COMPILADO_ARCO';
  EXECUTE format('REVOKE DELETE ON arc.categoria FROM %I', current_user);
  EXECUTE format('REVOKE DELETE ON aud.alerta_arco FROM %I', current_user);
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
ALTER TABLE arc.archivo FORCE ROW LEVEL SECURITY;

DROP POLICY alerta_arco_delete ON aud.alerta_arco;
DROP TABLE aud.aporte_arco;

ALTER TABLE aud.solicitud_arco
  DROP CONSTRAINT ck_solicitud_arco_respuesta,
  DROP CONSTRAINT ck_solicitud_arco_prorroga,
  DROP CONSTRAINT ck_solicitud_arco_decision,
  DROP COLUMN compilado_archivo_id,
  DROP COLUMN respondida_en,
  DROP COLUMN vence_original_en,
  DROP COLUMN prorrogada_en,
  DROP COLUMN prorroga_justificacion,
  DROP COLUMN prorrogada,
  DROP COLUMN ejecutada_en,
  DROP COLUMN decidida_por,
  DROP COLUMN decidida_en,
  DROP COLUMN fundamento,
  DROP COLUMN decision,
  DROP COLUMN atencion_iniciada_en;
ALTER TABLE aud.solicitud_arco FORCE ROW LEVEL SECURITY;
