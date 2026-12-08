-- 02q · Auditoría TR-AUD: solicitudes de derechos ARCO registradas por el responsable de datos del tenant, con
-- vencimiento en días hábiles y alertas al 50 % y 80 % del plazo (spec 64, TR-RF-088, TR-RN-029, TR-RNF-116).
-- PostgreSQL 16. Reversible: rollback/02q_aud_arco.sql.
-- El plazo y las fechas de alerta se calculan al registrar con el calendario de TR-CAT y se copian a la solicitud:
-- un cambio posterior del parámetro no la mueve. El número ARCO-AAAA-NNNNN sale de un contador por tenant y año.
-- Siembra la categoría DOCUMENTO_IDENTIDAD de TR-ARC y las plantillas base ARCO_CONSTANCIA y ARCO_POR_VENCER.

-- ---------------------------------------------------------------------
-- 1. Solicitud. Mutable (el spec 65 cambia estado y fechas); la evidencia va a aud.evento_auditoria. Los datos del
--    titular quedan aquí, protegidos por la RLS; el documento, en ARC con categoría sensible.
-- ---------------------------------------------------------------------
CREATE TABLE aud.solicitud_arco (
  -- Lo genera el cliente: sube el documento con este id antes de registrar.
  id                        uuid          PRIMARY KEY,
  tenant_id                 uuid          NOT NULL,
  numero                    varchar(16)   NOT NULL CHECK (numero ~ '^ARCO-[0-9]{4}-[0-9]{5}$'),
  derecho                   varchar(15)   NOT NULL CHECK (derecho IN ('ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION')),
  descripcion               varchar(2000) NOT NULL CHECK (char_length(btrim(descripcion)) >= 10),
  canal                     varchar(10)   NOT NULL CHECK (canal IN ('PRESENCIAL', 'CORREO')),
  -- Los mismos tipos que per.persona (TIPOS_DOCUMENTO_PERSONA).
  titular_tipo_documento    varchar(20)   NOT NULL CHECK (titular_tipo_documento IN ('DNI', 'CE', 'RUC', 'PASAPORTE')),
  titular_numero_documento  varchar(20)   NOT NULL CHECK (char_length(btrim(titular_numero_documento)) >= 1),
  titular_nombre            varchar(200)  NOT NULL CHECK (char_length(btrim(titular_nombre)) >= 1),
  titular_correo            varchar(254)  NULL,
  -- La persona de PER con ese documento, si existía al registrar.
  persona_titular_id        uuid          NULL,
  documento_archivo_id      uuid          NOT NULL,
  estado                    varchar(15)   NOT NULL CHECK (estado IN
                              ('REGISTRADA', 'EN_ATENCION', 'EN_EJECUCION', 'RESPONDIDA', 'IMPROCEDENTE', 'CERRADA')),
  recibida_en               date          NOT NULL,
  plazo_dias_habiles        smallint      NOT NULL CHECK (plazo_dias_habiles >= 1),
  vence_en                  date          NOT NULL,
  alerta_50_en              date          NOT NULL,
  alerta_80_en              date          NOT NULL,
  registrada_por            uuid          NULL,
  creado_en                 timestamptz   NOT NULL DEFAULT now(),
  modificado_en             timestamptz   NULL,
  version                   integer       NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT ux_solicitud_arco_numero UNIQUE (tenant_id, numero),
  CONSTRAINT ck_solicitud_arco_correo CHECK (canal <> 'CORREO' OR titular_correo IS NOT NULL),
  CONSTRAINT ck_solicitud_arco_vence CHECK (vence_en > recibida_en)
);
CREATE INDEX ix_solicitud_arco_estado_vence ON aud.solicitud_arco (tenant_id, estado, vence_en);
CREATE INDEX ix_solicitud_arco_titular ON aud.solicitud_arco (tenant_id, titular_tipo_documento, titular_numero_documento);

-- Una fila por umbral emitido: la PK es la garantía de una sola alerta aunque corran dos workers.
CREATE TABLE aud.alerta_arco (
  solicitud_id  uuid        NOT NULL REFERENCES aud.solicitud_arco (id),
  umbral        smallint    NOT NULL CHECK (umbral IN (50, 80)),
  emitida_en    timestamptz NOT NULL,
  tenant_id     uuid        NOT NULL,
  PRIMARY KEY (solicitud_id, umbral)
);

-- Último número de ARCO-AAAA-NNNNN por tenant y año; se toma bloqueado en la transacción del registro.
CREATE TABLE aud.contador_arco (
  tenant_id  uuid     NOT NULL,
  anio       smallint NOT NULL CHECK (anio BETWEEN 2000 AND 9999),
  ultimo     integer  NOT NULL CHECK (ultimo BETWEEN 0 AND 99999),
  PRIMARY KEY (tenant_id, anio)
);

-- ---------------------------------------------------------------------
-- 2. RLS por app.tenant_id. Sin DELETE: una solicitud se cierra, no se borra (la anonimización es el spec 68).
-- ---------------------------------------------------------------------
ALTER TABLE aud.solicitud_arco ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.solicitud_arco FORCE ROW LEVEL SECURITY;
ALTER TABLE aud.alerta_arco ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.alerta_arco FORCE ROW LEVEL SECURITY;
ALTER TABLE aud.contador_arco ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.contador_arco FORCE ROW LEVEL SECURITY;

CREATE POLICY solicitud_arco_select ON aud.solicitud_arco FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY solicitud_arco_insert ON aud.solicitud_arco FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY solicitud_arco_update ON aud.solicitud_arco FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY alerta_arco_select ON aud.alerta_arco FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY alerta_arco_insert ON aud.alerta_arco FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY contador_arco_select ON aud.contador_arco FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY contador_arco_insert ON aud.contador_arco FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY contador_arco_update ON aud.contador_arco FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 3. Control diario entre tenants: solicitudes abiertas cuya fecha de alerta llegó y que no tienen la alerta de ese
--    umbral. Devuelve solo (tenant_id, solicitud_id, umbral); el worker relee cada solicitud con el contexto de su
--    tenant y la RLS. Dueño org_lector, como aud.incidentes_por_alertar (02o): el GRANT sobre el esquema se repite
--    por si 02o no está (es idempotente) y el inverso no lo quita.
-- ---------------------------------------------------------------------
GRANT USAGE, CREATE ON SCHEMA aud TO org_lector;
GRANT SELECT ON aud.solicitud_arco, aud.alerta_arco TO org_lector;
CREATE POLICY solicitud_arco_lector ON aud.solicitud_arco FOR SELECT TO org_lector USING (true);
CREATE POLICY alerta_arco_lector ON aud.alerta_arco FOR SELECT TO org_lector USING (true);

CREATE FUNCTION aud.arco_por_alertar(p_hoy date, p_limite integer)
RETURNS TABLE (tenant_id uuid, solicitud_id uuid, umbral integer)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = aud, pg_temp AS $$
  SELECT s.tenant_id, s.id, u.umbral
    FROM aud.solicitud_arco s
   CROSS JOIN LATERAL (VALUES (50, s.alerta_50_en), (80, s.alerta_80_en)) AS u (umbral, alerta_en)
   WHERE s.estado IN ('REGISTRADA', 'EN_ATENCION', 'EN_EJECUCION')
     AND u.alerta_en <= p_hoy
     AND NOT EXISTS (SELECT 1 FROM aud.alerta_arco a WHERE a.solicitud_id = s.id AND a.umbral = u.umbral)
   ORDER BY s.vence_en, s.id, u.umbral
   LIMIT p_limite;
$$;

ALTER FUNCTION aud.arco_por_alertar(date, integer) OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION aud.arco_por_alertar(date, integer) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 4. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON aud.solicitud_arco, aud.alerta_arco, aud.contador_arco FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON aud.solicitud_arco, aud.contador_arco TO %I', current_user);
  EXECUTE format('GRANT SELECT, INSERT ON aud.alerta_arco TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON aud.solicitud_arco, aud.alerta_arco, aud.contador_arco FROM %I', current_user);
  EXECUTE format('REVOKE UPDATE ON aud.alerta_arco FROM %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION aud.arco_por_alertar(date, integer) TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON aud.solicitud_arco, aud.alerta_arco, aud.contador_arco FROM anon, authenticated;
    REVOKE ALL ON FUNCTION aud.arco_por_alertar(date, integer) FROM anon, authenticated;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 5. Documento de identidad del titular en TR-ARC: sensible, así que su descarga queda auditada. 01m_arc.sql le
--    quitó INSERT sobre arc.categoria al rol que migra: se le devuelve solo para sembrarla (patrón de 01y y 02m).
-- ---------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT INSERT ON arc.categoria TO %I', current_user);
  INSERT INTO arc.categoria (codigo, mimes_permitidos, tamano_max_bytes, sensible)
  VALUES ('DOCUMENTO_IDENTIDAD', ARRAY['application/pdf', 'image/jpeg', 'image/png'], 10485760, true);
  EXECUTE format('REVOKE INSERT ON arc.categoria FROM %I', current_user);
END
$$;

-- ---------------------------------------------------------------------
-- 6. Plantillas base (TR-NOT). No personalizables, como las de incidentes: textos de cumplimiento legal. Ninguna
--    variable lleva el documento, el nombre, el correo ni la descripción del titular (TR-RNF-026).
--    Sin FORCE para que el dueño escriba las filas base (la política de escritura solo deja filas del tenant).
-- ---------------------------------------------------------------------
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables, personalizable)
VALUES
(
  '64000000-0000-0000-0000-000000000001', NULL, 'ARCO_CONSTANCIA', 'Constancia de una solicitud de derechos ARCO', 'CORREO', 'es', 1,
  'Recibimos tu solicitud {{numero}}',
  '<p>Hola:</p><p>Registramos tu solicitud de derechos ARCO <strong>{{numero}}</strong> para ejercer tu derecho de {{derecho}}, recibida el {{recibida_en}}.</p><p>Te responderemos a más tardar el {{vence_en}}, dentro del plazo en días hábiles de la Ley 29733 de Protección de Datos Personales.</p><p>Guarda este número para cualquier consulta sobre tu solicitud.</p>',
  '[{"nombre":"numero","tipo":"texto","ejemplo":"ARCO-2026-00012"},
    {"nombre":"derecho","tipo":"texto","ejemplo":"acceso"},
    {"nombre":"recibida_en","tipo":"texto","ejemplo":"12/10/2026"},
    {"nombre":"vence_en","tipo":"texto","ejemplo":"09/11/2026"}]',
  false
),
(
  '64000000-0000-0000-0000-000000000002', NULL, 'ARCO_POR_VENCER', 'Alerta de plazo de una solicitud de derechos ARCO', 'CORREO', 'es', 1,
  'Solicitud ARCO {{numero}} por vencer en {{dias}} días hábiles',
  '<p><strong>Solicitud ARCO {{numero}} por vencer en {{dias}} días hábiles</strong>.</p><p>El plazo legal para responder al titular vence el {{vence_en}}.</p><p>Revisa la solicitud en la bandeja de solicitudes ARCO.</p>',
  '[{"nombre":"numero","tipo":"texto","ejemplo":"ARCO-2026-00012"},
    {"nombre":"dias","tipo":"numero","ejemplo":"2"},
    {"nombre":"vence_en","tipo":"texto","ejemplo":"24/10/2026"}]',
  false
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
