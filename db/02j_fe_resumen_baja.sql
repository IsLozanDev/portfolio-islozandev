-- 02j · Facturación electrónica TR-FE: resumen diario de boletas y comunicación de baja, con ticket asíncrono de
-- SUNAT (spec 55, TR-RF-057 y TR-RF-058). PostgreSQL 16. Reversible: rollback/02j_fe_resumen_baja.sql.
-- El resumen (RC) y la comunicación de baja (RA) comparten el ciclo PENDIENTE → ENVIADO (ticket) → ACEPTADO o
-- RECHAZADO. Su correlativo es propio de FE: MAX(n)+1 por emisor y fecha de generación, con la fila del emisor
-- bloqueada. No se guardan datos del adquirente: las líneas del resumen se arman del comprobante al enviar.

-- ---------------------------------------------------------------------
-- 1. Resumen diario (RC-AAAAMMDD-n) y sus ítems.
-- ---------------------------------------------------------------------
CREATE TABLE fe.resumen_diario (
  id                    uuid PRIMARY KEY,
  tenant_id             uuid        NOT NULL,
  empresa_id            uuid        NOT NULL,
  emisor_id             uuid        NOT NULL REFERENCES fe.emisor (id),
  fecha_emision         date        NOT NULL,
  fecha_generacion      date        NOT NULL,
  correlativo           integer     NOT NULL CHECK (correlativo > 0),
  identificador         varchar(20) NOT NULL CHECK (identificador ~ '^RC-[0-9]{8}-[0-9]{1,5}$'),
  estado                varchar(10) NOT NULL CHECK (estado IN ('PENDIENTE','ENVIADO','ACEPTADO','RECHAZADO')),
  ticket                varchar(50),
  xml_archivo_id        uuid,
  cdr_archivo_id        uuid,
  codigo_respuesta      varchar(10),
  descripcion_respuesta varchar(500),
  enviado_en            timestamptz,
  respondido_en         timestamptz,
  creado_en             timestamptz NOT NULL,
  version               integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT uq_resumen_correlativo UNIQUE (tenant_id, emisor_id, fecha_generacion, correlativo),
  CONSTRAINT ck_resumen_ticket CHECK (estado = 'PENDIENTE' OR ticket IS NOT NULL OR estado = 'RECHAZADO')
);
CREATE INDEX ix_resumen_en_curso ON fe.resumen_diario (emisor_id) WHERE estado IN ('PENDIENTE','ENVIADO');

CREATE TABLE fe.resumen_item (
  resumen_id      uuid        NOT NULL REFERENCES fe.resumen_diario (id),
  comprobante_id  uuid        NOT NULL REFERENCES fe.comprobante (id),
  tenant_id       uuid        NOT NULL,
  accion          varchar(10) NOT NULL CHECK (accion IN ('ADICIONAR','MODIFICAR','ANULAR')),
  PRIMARY KEY (resumen_id, comprobante_id),
  -- Un comprobante entra una sola vez por acción: dos barridos o dos workers no lo informan dos veces.
  CONSTRAINT uq_resumen_item_accion UNIQUE (comprobante_id, accion)
);

-- ---------------------------------------------------------------------
-- 2. Comunicación de baja (RA-AAAAMMDD-n): una por solicitud, con las mismas columnas de envío que el resumen.
-- ---------------------------------------------------------------------
CREATE TABLE fe.comunicacion_baja (
  id                    uuid PRIMARY KEY,
  tenant_id             uuid        NOT NULL,
  empresa_id            uuid        NOT NULL,
  emisor_id             uuid        NOT NULL REFERENCES fe.emisor (id),
  fecha_emision         date        NOT NULL,
  fecha_generacion      date        NOT NULL,
  correlativo           integer     NOT NULL CHECK (correlativo > 0),
  identificador         varchar(20) NOT NULL CHECK (identificador ~ '^RA-[0-9]{8}-[0-9]{1,5}$'),
  estado                varchar(10) NOT NULL CHECK (estado IN ('PENDIENTE','ENVIADO','ACEPTADO','RECHAZADO')),
  ticket                varchar(50),
  xml_archivo_id        uuid,
  cdr_archivo_id        uuid,
  codigo_respuesta      varchar(10),
  descripcion_respuesta varchar(500),
  enviado_en            timestamptz,
  respondido_en         timestamptz,
  creado_en             timestamptz NOT NULL,
  version               integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT uq_comunicacion_baja_correlativo UNIQUE (tenant_id, emisor_id, fecha_generacion, correlativo),
  CONSTRAINT ck_comunicacion_baja_ticket CHECK (estado = 'PENDIENTE' OR ticket IS NOT NULL OR estado = 'RECHAZADO')
);
CREATE INDEX ix_comunicacion_baja_en_curso ON fe.comunicacion_baja (emisor_id) WHERE estado IN ('PENDIENTE','ENVIADO');

-- ---------------------------------------------------------------------
-- 3. Solicitud de baja: por comunicación (factura y sus notas, serie F) o por el resumen (boleta y sus notas, serie B).
--    Una sola viva por comprobante; una RECHAZADA libera el comprobante para otra.
-- ---------------------------------------------------------------------
CREATE TABLE fe.solicitud_baja (
  id                   uuid PRIMARY KEY,
  tenant_id            uuid         NOT NULL,
  comprobante_id       uuid         NOT NULL REFERENCES fe.comprobante (id),
  motivo               varchar(100) NOT NULL CHECK (char_length(motivo) BETWEEN 5 AND 100),
  via                  varchar(7)   NOT NULL CHECK (via IN ('BAJA','RESUMEN')),
  estado               varchar(10)  NOT NULL CHECK (estado IN ('SOLICITADA','ENVIADA','ACEPTADA','RECHAZADA')),
  comunicacion_baja_id uuid REFERENCES fe.comunicacion_baja (id),
  resumen_id           uuid REFERENCES fe.resumen_diario (id),
  solicitado_por       uuid,
  solicitado_en        timestamptz  NOT NULL,
  version              integer      NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT ck_solicitud_baja_via CHECK ((via = 'BAJA' AND resumen_id IS NULL) OR (via = 'RESUMEN' AND comunicacion_baja_id IS NULL))
);
CREATE UNIQUE INDEX ux_solicitud_baja_viva ON fe.solicitud_baja (comprobante_id) WHERE estado <> 'RECHAZADA';
CREATE INDEX ix_solicitud_baja_por_resumir ON fe.solicitud_baja (comprobante_id) WHERE via = 'RESUMEN' AND estado = 'SOLICITADA' AND resumen_id IS NULL;

-- Candidatos del resumen: boletas y notas de boleta en modo RESUMEN que esperan envío.
CREATE INDEX ix_comprobante_resumen_pendiente ON fe.comprobante (emisor_id, fecha_emision)
  WHERE modo_envio = 'RESUMEN' AND estado = 'PENDIENTE_ENVIO';

-- ---------------------------------------------------------------------
-- 4. Inmutabilidad: un documento o una solicitud en estado final no cambia; nada se borra. Los ítems solo se insertan.
-- ---------------------------------------------------------------------
CREATE FUNCTION fe.proteger_envio_asincrono() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  estados_finales CONSTANT text[] := ARRAY['ACEPTADO', 'RECHAZADO', 'ACEPTADA', 'RECHAZADA'];
BEGIN
  IF TG_OP = 'UPDATE' AND NOT (OLD.estado = ANY (estados_finales)) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'fe.% en estado % es definitivo y no cambia', TG_TABLE_NAME, OLD.estado
      USING ERRCODE = 'restrict_violation';
  END IF;
  RAISE EXCEPTION '% sobre fe.% no está permitido', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TRIGGER tg_proteger_resumen_diario BEFORE UPDATE OR DELETE ON fe.resumen_diario
  FOR EACH ROW EXECUTE FUNCTION fe.proteger_envio_asincrono();
CREATE TRIGGER tg_proteger_comunicacion_baja BEFORE UPDATE OR DELETE ON fe.comunicacion_baja
  FOR EACH ROW EXECUTE FUNCTION fe.proteger_envio_asincrono();
CREATE TRIGGER tg_proteger_solicitud_baja BEFORE UPDATE OR DELETE ON fe.solicitud_baja
  FOR EACH ROW EXECUTE FUNCTION fe.proteger_envio_asincrono();

-- ---------------------------------------------------------------------
-- 5. TR-RN-022 con la baja: un aceptado solo pasa a ANULADO cambiando estado, version y modificado_en; ANULADO es
--    definitivo. Se conserva la excepción del CDR recuperado de 02h, salvo en un ANULADO.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fe.proteger_comprobante() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  columnas_mutables CONSTANT text[] := ARRAY['estado', 'version', 'modificado_en', 'hash', 'xml_archivo_id', 'cdr_archivo_id',
                                             'codigo_respuesta', 'descripcion_respuesta', 'observaciones', 'respondido_en'];
  columnas_completables CONSTANT text[] := ARRAY['version', 'modificado_en', 'xml_archivo_id', 'cdr_archivo_id'];
  columnas_anulacion CONSTANT text[] := ARRAY['estado', 'version', 'modificado_en'];
  estados_aceptados CONSTANT text[] := ARRAY['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];
  estados_finales CONSTANT text[] := ARRAY['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'RECHAZADO', 'ANULADO'];
BEGIN
  -- Anidado: la misma función protege líneas y cuotas, que no tienen estado, y plpgsql no corta un AND.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'comprobante' THEN
    IF OLD.estado = ANY (estados_finales) THEN
      IF OLD.estado = ANY (estados_aceptados) AND NEW.estado = 'ANULADO'
         AND (to_jsonb(NEW) - columnas_anulacion) = (to_jsonb(OLD) - columnas_anulacion) THEN
        RETURN NEW;
      END IF;
      IF OLD.estado <> 'ANULADO'
         AND (to_jsonb(NEW) - columnas_completables) = (to_jsonb(OLD) - columnas_completables)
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
-- 6. El barrido del CDR faltante (56b) no toma los comprobantes informados por resumen: su CDR es el del resumen.
-- ---------------------------------------------------------------------
DROP INDEX fe.ix_comprobante_sin_cdr;
CREATE INDEX ix_comprobante_sin_cdr ON fe.comprobante (respondido_en)
  WHERE cdr_archivo_id IS NULL AND estado IN ('ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES') AND modo_envio = 'INDIVIDUAL';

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
     AND c.modo_envio = 'INDIVIDUAL'
     AND c.respondido_en <= p_antes
   ORDER BY consulta.ultima NULLS FIRST, c.respondido_en
   LIMIT p_limite;
$$;

-- ---------------------------------------------------------------------
-- 7. RLS por app.tenant_id, como el resto de fe. Sin DELETE.
-- ---------------------------------------------------------------------
ALTER TABLE fe.resumen_diario ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.resumen_diario FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.resumen_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.resumen_item FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.comunicacion_baja ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.comunicacion_baja FORCE ROW LEVEL SECURITY;
ALTER TABLE fe.solicitud_baja ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.solicitud_baja FORCE ROW LEVEL SECURITY;

CREATE POLICY resumen_diario_select ON fe.resumen_diario FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY resumen_diario_insert ON fe.resumen_diario FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY resumen_diario_update ON fe.resumen_diario FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY resumen_item_select ON fe.resumen_item FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY resumen_item_insert ON fe.resumen_item FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY comunicacion_baja_select ON fe.comunicacion_baja FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY comunicacion_baja_insert ON fe.comunicacion_baja FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY comunicacion_baja_update ON fe.comunicacion_baja FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY solicitud_baja_select ON fe.solicitud_baja FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY solicitud_baja_insert ON fe.solicitud_baja FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY solicitud_baja_update ON fe.solicitud_baja FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 8. Barrido entre tenants: los emisores con candidatos al resumen, con bajas de boleta por resumir o con documentos
--    PENDIENTE o ENVIADO. Una baja cuya boleta ya tuvo un ANULAR (resumen rechazado) no cuenta: su reenvío es manual
--    (specs 57 y 58). Devuelve solo ids; el worker relee con la RLS. Dueño org_lector, como fe.reintentos_debidos.
-- ---------------------------------------------------------------------
GRANT SELECT ON fe.resumen_diario, fe.resumen_item, fe.comunicacion_baja, fe.solicitud_baja TO org_lector;
CREATE POLICY resumen_diario_lector ON fe.resumen_diario FOR SELECT TO org_lector USING (true);
CREATE POLICY resumen_item_lector ON fe.resumen_item FOR SELECT TO org_lector USING (true);
CREATE POLICY comunicacion_baja_lector ON fe.comunicacion_baja FOR SELECT TO org_lector USING (true);
CREATE POLICY solicitud_baja_lector ON fe.solicitud_baja FOR SELECT TO org_lector USING (true);

CREATE FUNCTION fe.emisores_con_resumen_pendiente()
RETURNS TABLE (tenant_id uuid, emisor_id uuid, empresa_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = fe, pg_temp AS $$
  SELECT c.tenant_id, c.emisor_id, c.empresa_id
    FROM fe.comprobante c
   WHERE c.modo_envio = 'RESUMEN'
     AND c.estado = 'PENDIENTE_ENVIO'
     AND c.serie LIKE 'B%'
     AND NOT EXISTS (SELECT 1 FROM fe.resumen_item i WHERE i.comprobante_id = c.id AND i.accion = 'ADICIONAR')
  UNION
  SELECT c.tenant_id, c.emisor_id, c.empresa_id
    FROM fe.solicitud_baja s
    JOIN fe.comprobante c ON c.id = s.comprobante_id
   WHERE s.via = 'RESUMEN'
     AND s.estado = 'SOLICITADA'
     AND s.resumen_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM fe.resumen_item i WHERE i.comprobante_id = c.id AND i.accion = 'ANULAR')
  UNION
  SELECT r.tenant_id, r.emisor_id, r.empresa_id FROM fe.resumen_diario r WHERE r.estado IN ('PENDIENTE', 'ENVIADO')
  UNION
  SELECT b.tenant_id, b.emisor_id, b.empresa_id FROM fe.comunicacion_baja b WHERE b.estado IN ('PENDIENTE', 'ENVIADO');
$$;

ALTER FUNCTION fe.emisores_con_resumen_pendiente() OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION fe.emisores_con_resumen_pendiente() FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 9. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON fe.resumen_diario, fe.resumen_item, fe.comunicacion_baja, fe.solicitud_baja FROM PUBLIC;
REVOKE ALL ON FUNCTION fe.proteger_envio_asincrono() FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON fe.resumen_diario, fe.comunicacion_baja, fe.solicitud_baja TO %I', current_user);
  EXECUTE format('GRANT SELECT, INSERT ON fe.resumen_item TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON fe.resumen_diario, fe.resumen_item, fe.comunicacion_baja, fe.solicitud_baja FROM %I', current_user);
  EXECUTE format('REVOKE UPDATE ON fe.resumen_item FROM %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION fe.emisores_con_resumen_pendiente() TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON fe.resumen_diario, fe.resumen_item, fe.comunicacion_baja, fe.solicitud_baja FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.proteger_envio_asincrono() FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.emisores_con_resumen_pendiente() FROM anon, authenticated;
  END IF;
END
$$;
