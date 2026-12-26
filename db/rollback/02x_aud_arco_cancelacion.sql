-- Deja aud y ntf.plantilla como los dejó 02w_per_anonimizacion: sin la ejecución de cancelaciones ARCO (spec 68).
-- Se niega si hay resultados de cancelación (son evidencia de que se atendió el derecho) o si la plantilla base tiene
-- personalizaciones o mensajes. FORCE ROW LEVEL SECURITY se quita para ver las filas de todos los tenants y se repone
-- al final; aud.cancelacion_arco se borra.
ALTER TABLE aud.cancelacion_arco NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  base constant uuid := '68000000-0000-0000-0000-000000000001';
BEGIN
  IF EXISTS (SELECT 1 FROM aud.cancelacion_arco) THEN
    RAISE EXCEPTION 'Hay resultados de cancelaciones ARCO: no se revierte 02x_aud_arco_cancelacion con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = base) OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = base) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de ARCO_CANCELACION_EJECUTADA: no se revierte 02x_aud_arco_cancelacion con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = base;
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;

DROP TABLE aud.cancelacion_arco;
