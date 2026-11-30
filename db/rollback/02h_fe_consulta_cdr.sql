-- Deja fe como lo dejó 02g_not_aviso_envio_por_vencer. Se niega si hay intentos YA_REGISTRADO o CONSULTA_CDR, o
-- reintentos con YA_REGISTRADO: los CHECK de 01x y 02f no los admiten. FORCE ROW LEVEL SECURITY se quita para contar
-- los de todos los tenants y se repone antes de seguir.
ALTER TABLE fe.envio NO FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.reintento_envio NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.envio WHERE resultado IN ('YA_REGISTRADO', 'CONSULTA_CDR'))
     OR EXISTS (SELECT 1 FROM fe.reintento_envio WHERE ultimo_resultado = 'YA_REGISTRADO') THEN
    RAISE EXCEPTION 'Hay intentos o reintentos YA_REGISTRADO o CONSULTA_CDR: no se revierte 02h_fe_consulta_cdr con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;
ALTER TABLE fe.envio FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.reintento_envio FORCE ROW LEVEL SECURITY;

UPDATE cat.catalogo_item
   SET atributos = atributos - 'url_consulta_produccion'
 WHERE id = 'ca700000-0000-0000-0020-000000000003';

DROP FUNCTION fe.comprobantes_sin_cdr(timestamptz, integer);
DROP POLICY envio_lector ON fe.envio;
DROP POLICY comprobante_lector ON fe.comprobante;
REVOKE SELECT ON fe.comprobante, fe.envio FROM org_lector;
DROP INDEX fe.ix_comprobante_sin_cdr;

-- El trigger de 01x: un estado final no cambia.
CREATE OR REPLACE FUNCTION fe.proteger_comprobante() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  columnas_mutables CONSTANT text[] := ARRAY['estado', 'version', 'modificado_en', 'hash', 'xml_archivo_id', 'cdr_archivo_id',
                                             'codigo_respuesta', 'descripcion_respuesta', 'observaciones', 'respondido_en'];
  estados_finales CONSTANT text[] := ARRAY['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'RECHAZADO'];
BEGIN
  -- Anidado: la misma función protege líneas y cuotas, que no tienen estado, y plpgsql no corta un AND.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'comprobante' THEN
    IF OLD.estado = ANY (estados_finales) THEN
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

ALTER TABLE fe.reintento_envio DROP CONSTRAINT reintento_envio_ultimo_resultado_check;
ALTER TABLE fe.reintento_envio ADD CONSTRAINT reintento_envio_ultimo_resultado_check CHECK (ultimo_resultado IN
  ('ERROR_TECNICO','CREDENCIAL_INVALIDA','NO_ENVIADO'));

ALTER TABLE fe.envio DROP CONSTRAINT envio_resultado_check;
ALTER TABLE fe.envio ADD CONSTRAINT envio_resultado_check CHECK (resultado IN
  ('ACEPTADO','ACEPTADO_CON_OBSERVACIONES','RECHAZADO','ERROR_TECNICO','CREDENCIAL_INVALIDA','NO_ENVIADO'));
