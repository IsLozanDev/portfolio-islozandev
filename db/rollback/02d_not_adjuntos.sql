-- Deja ntf como lo dejó 02b_not_plantilla_personalizable: sin adjuntos ni la plantilla base CPE_EMITIDO (spec 59).
-- Se niega si CPE_EMITIDO tiene personalizaciones o mensajes, o si hay mensajes con adjuntos: se perderían las
-- referencias a los archivos enviados. FORCE ROW LEVEL SECURITY se quita para ver las filas de todos los tenants y
-- borrar la base; se repone al final.
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje NO FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje_adjunto NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  base constant uuid := '59000000-0000-0000-0000-000000000001';
BEGIN
  IF EXISTS (SELECT 1 FROM ntf.plantilla WHERE plantilla_base_id = base)
     OR EXISTS (SELECT 1 FROM ntf.mensaje WHERE plantilla_id = base)
     OR EXISTS (SELECT 1 FROM ntf.mensaje_adjunto) THEN
    RAISE EXCEPTION 'Hay personalizaciones o mensajes de CPE_EMITIDO, o mensajes con adjuntos: no se revierte 02d_not_adjuntos con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  DELETE FROM ntf.plantilla WHERE id = base;
END
$$;
ALTER TABLE ntf.mensaje FORCE ROW LEVEL SECURITY;
ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;

DROP TABLE ntf.mensaje_adjunto;
DROP FUNCTION ntf.mensaje_adjunto_solo_insercion();
