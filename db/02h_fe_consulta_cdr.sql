-- 02h · Facturación electrónica TR-FE: «ya registrado» (1033), consulta del CDR y CDR que faltó (spec 56b).
-- PostgreSQL 16. Reversible: rollback/02h_fe_consulta_cdr.sql.
-- El 1033 sale cuando el worker cayó entre el sendBill y la transacción: el comprobante llegó y hay que preguntar
-- cómo quedó (getStatusCdr). Si ARC falló después de la respuesta, el comprobante quedó final sin CDR (spec 52): el
-- barrido lo recupera. Es la única excepción a TR-RN-022 y no cambia nada tributario: el estado y el hash ya estaban.

-- ---------------------------------------------------------------------
-- 1. Resultados nuevos. YA_REGISTRADO: el envío respondió 1033. CONSULTA_CDR: la consulta del CDR de un
--    comprobante ya final, registrada como intento.
-- ---------------------------------------------------------------------
ALTER TABLE fe.envio DROP CONSTRAINT envio_resultado_check;
ALTER TABLE fe.envio ADD CONSTRAINT envio_resultado_check CHECK (resultado IN
  ('ACEPTADO','ACEPTADO_CON_OBSERVACIONES','RECHAZADO','ERROR_TECNICO','CREDENCIAL_INVALIDA','NO_ENVIADO','YA_REGISTRADO','CONSULTA_CDR'));

ALTER TABLE fe.reintento_envio DROP CONSTRAINT reintento_envio_ultimo_resultado_check;
ALTER TABLE fe.reintento_envio ADD CONSTRAINT reintento_envio_ultimo_resultado_check CHECK (ultimo_resultado IN
  ('ERROR_TECNICO','CREDENCIAL_INVALIDA','NO_ENVIADO','YA_REGISTRADO'));

-- ---------------------------------------------------------------------
-- 2. Inmutabilidad (TR-RN-022) con una excepción: en un estado final, cdr_archivo_id y xml_archivo_id pasan de NULL
--    a un valor, una sola vez, junto con version y modificado_en. Nada más cambia.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 3. Barrido del CDR que falta, entre tenants. Solo los aceptados: un rechazo por fault nunca trae CDR y se
--    consultaría sin fin. Primero los que nunca se consultaron o hace más que se consultaron, para que los que
--    siguen sin CDR no tapen a los nuevos. Devuelve solo (comprobante_id, tenant_id); el worker relee con la RLS.
--    Dueño org_lector, como fe.reintentos_debidos (02f).
-- ---------------------------------------------------------------------
CREATE INDEX ix_comprobante_sin_cdr ON fe.comprobante (respondido_en)
  WHERE cdr_archivo_id IS NULL AND estado IN ('ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES');

GRANT SELECT ON fe.comprobante, fe.envio TO org_lector;
CREATE POLICY comprobante_lector ON fe.comprobante FOR SELECT TO org_lector USING (true);
CREATE POLICY envio_lector ON fe.envio FOR SELECT TO org_lector USING (true);

CREATE FUNCTION fe.comprobantes_sin_cdr(p_antes timestamptz, p_limite integer)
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

ALTER FUNCTION fe.comprobantes_sin_cdr(timestamptz, integer) OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION fe.comprobantes_sin_cdr(timestamptz, integer) FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT EXECUTE ON FUNCTION fe.comprobantes_sin_cdr(timestamptz, integer) TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION fe.comprobantes_sin_cdr(timestamptz, integer) FROM anon, authenticated;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 4. URL del billConsultService (getStatusCdr) en el ítem SUNAT: solo existe en producción y su host ya está en
--    dominios_permitidos (01v). El trigger sube la versión de PROVEEDOR_FE y así se invalida la caché de ítems.
-- ---------------------------------------------------------------------
UPDATE cat.catalogo_item
   SET atributos = atributos || '{"url_consulta_produccion": "https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService"}'::jsonb
 WHERE id = 'ca700000-0000-0000-0020-000000000003';
