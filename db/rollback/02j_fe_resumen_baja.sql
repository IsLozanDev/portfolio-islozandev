-- Deja fe como lo dejó 02i_cfg_parametro_editable (fe como en 02h_fe_consulta_cdr). Se niega si hay resúmenes,
-- comunicaciones o solicitudes de baja, o comprobantes ANULADO: el trigger de 02h no los admite y borrarlos perdería
-- lo informado a SUNAT. FORCE ROW LEVEL SECURITY se quita para contar los de todos los tenants y se repone antes de seguir.
ALTER TABLE fe.comprobante NO FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.resumen_diario NO FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.comunicacion_baja NO FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.solicitud_baja NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.resumen_diario)
     OR EXISTS (SELECT 1 FROM fe.comunicacion_baja)
     OR EXISTS (SELECT 1 FROM fe.solicitud_baja)
     OR EXISTS (SELECT 1 FROM fe.comprobante WHERE estado = 'ANULADO') THEN
    RAISE EXCEPTION 'Hay resúmenes, bajas o comprobantes ANULADO: no se revierte 02j_fe_resumen_baja con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;
ALTER TABLE fe.comprobante FORCE ROW LEVEL SECURITY;

DROP FUNCTION fe.emisores_con_resumen_pendiente();
DROP TABLE fe.solicitud_baja;
DROP TABLE fe.comunicacion_baja;
DROP TABLE fe.resumen_item;
DROP TABLE fe.resumen_diario;
DROP FUNCTION fe.proteger_envio_asincrono();
DROP INDEX fe.ix_comprobante_resumen_pendiente;

-- El índice y la función del barrido del CDR faltante de 02h.
DROP INDEX fe.ix_comprobante_sin_cdr;
CREATE INDEX ix_comprobante_sin_cdr ON fe.comprobante (respondido_en)
  WHERE cdr_archivo_id IS NULL AND estado IN ('ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES');

CREATE OR REPLACE FUNCTION fe.comprobantes_sin_cdr(p_antes timestamptz, p_limite integer)
RETURNS TABLE (comprobante_id uuid, tenant_id uuid)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = fe, pg_temp AS $$
  SELECT c.id, c.tenant_id
    FROM fe.comprobante c
    LEFT JOIN LATERAL (
      SELECT max(e.enviado_en) AS ultima
        FROM fe.envio e
       WHERE e.comprobante_id = c.id
         AND e.resultado = 'CONSULTA_CDR'
    ) consulta ON true
   WHERE c.cdr_archivo_id IS NULL
     AND c.estado IN ('ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES')
     AND c.respondido_en <= p_antes
   ORDER BY consulta.ultima NULLS FIRST, c.respondido_en
   LIMIT p_limite;
$$;

-- El trigger de 02h: un estado final solo completa el CDR o el XML que faltaba.
CREATE OR REPLACE FUNCTION fe.proteger_comprobante() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  columnas_mutables CONSTANT text[] := ARRAY['estado', 'version', 'modificado_en', 'hash', 'xml_archivo_id', 'cdr_archivo_id',
                                             'codigo_respuesta', 'descripcion_respuesta', 'observaciones', 'respondido_en'];
  columnas_completables CONSTANT text[] := ARRAY['version', 'modificado_en', 'xml_archivo_id', 'cdr_archivo_id'];
  estados_finales CONSTANT text[] := ARRAY['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'RECHAZADO'];
BEGIN
  -- Anidado: la misma función protege líneas y cuotas, que no tienen estado, y plpgsql no corta un AND.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'comprobante' THEN
    IF OLD.estado = ANY (estados_finales) THEN
      IF (to_jsonb(NEW) - columnas_completables) = (to_jsonb(OLD) - columnas_completables)
         AND (OLD.cdr_archivo_id IS NULL OR NEW.cdr_archivo_id IS NOT DISTINCT FROM OLD.cdr_archivo_id)
         AND (OLD.xml_archivo_id IS NULL OR NEW.xml_archivo_id IS NOT DISTINCT FROM OLD.xml_archivo_id)
         AND ((OLD.cdr_archivo_id IS NULL AND NEW.cdr_archivo_id IS NOT NULL)
              OR (OLD.xml_archivo_id IS NULL AND NEW.xml_archivo_id IS NOT NULL)) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'El comprobante electrónico en estado % es definitivo y no cambia', OLD.estado
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF (to_jsonb(NEW) - columnas_mutables) = (to_jsonb(OLD) - columnas_mutables) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'El comprobante electrónico es inmutable: % sobre fe.% no está permitido', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END
$$;
