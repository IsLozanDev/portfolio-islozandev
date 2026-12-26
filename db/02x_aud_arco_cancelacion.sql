-- 02x · Auditoría TR-AUD: ejecución de la cancelación ARCO por los ejecutores de plataforma (spec 68, TR-RF-090,
-- TR-RN-028). PostgreSQL 16. Reversible: rollback/02x_aud_arco_cancelacion.sql.
-- Crea aud.cancelacion_arco y siembra la plantilla base ARCO_CANCELACION_EJECUTADA.

-- ---------------------------------------------------------------------
-- 1. Resultado por ejecutor (PER, NOT, FE): una fila por solicitud y ejecutor. El detalle solo lleva conteos, nunca
--    los valores borrados (TR-RNF-026). Un ERROR se reintenta con un UPDATE; no se borra nada.
-- ---------------------------------------------------------------------
CREATE TABLE aud.cancelacion_arco (
  solicitud_id  uuid        NOT NULL REFERENCES aud.solicitud_arco (id),
  ejecutor      varchar(40) NOT NULL CHECK (ejecutor ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  tenant_id     uuid        NOT NULL,
  resultado     varchar(16) NOT NULL CHECK (resultado IN ('PENDIENTE', 'ANONIMIZADO', 'BLOQUEADO_LEGAL', 'SIN_DATOS', 'ERROR')),
  detalle       jsonb       NULL CHECK (detalle IS NULL OR jsonb_typeof(detalle) = 'object'),
  ejecutado_en  timestamptz NULL,
  intentos      smallint    NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  PRIMARY KEY (solicitud_id, ejecutor),
  CONSTRAINT ck_cancelacion_arco_ejecutado CHECK
    ((resultado IN ('ANONIMIZADO', 'BLOQUEADO_LEGAL', 'SIN_DATOS')) = (ejecutado_en IS NOT NULL))
);

ALTER TABLE aud.cancelacion_arco ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.cancelacion_arco FORCE ROW LEVEL SECURITY;

CREATE POLICY cancelacion_arco_select ON aud.cancelacion_arco FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY cancelacion_arco_insert ON aud.cancelacion_arco FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY cancelacion_arco_update ON aud.cancelacion_arco FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 2. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON aud.cancelacion_arco FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON aud.cancelacion_arco TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON aud.cancelacion_arco FROM %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON aud.cancelacion_arco FROM anon, authenticated;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 3. Plantilla base (TR-NOT) de la respuesta a una cancelación ejecutada. No personalizable: texto de cumplimiento
--    legal. `sistemas` es el resultado por sistema («Personas: anonimizado. Facturación: 3 comprobantes conservados
--    por obligación legal.»); ninguna variable lleva el documento, el nombre ni el correo del titular (TR-RNF-026).
--    Sin FORCE para que el dueño escriba la fila base (la política de escritura solo deja filas del tenant).
-- ---------------------------------------------------------------------
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables, personalizable)
VALUES (
  '68000000-0000-0000-0000-000000000001', NULL, 'ARCO_CANCELACION_EJECUTADA', 'Cancelación ejecutada de una solicitud de derechos ARCO', 'CORREO', 'es', 1,
  'Cancelamos tus datos personales ({{numero}})',
  '<p>Hola:</p><p>Atendimos tu solicitud de derechos ARCO <strong>{{numero}}</strong> para cancelar tus datos personales. Resultado: <strong>{{resultado}}</strong>.</p><p>{{fundamento}}</p><p>Lo que hicimos en cada sistema: {{sistemas}}</p><p>Conservamos tu solicitud y tu documento de identidad como evidencia de que atendimos tu derecho.</p>',
  '[{"nombre":"numero","tipo":"texto","ejemplo":"ARCO-2026-00012"},
    {"nombre":"resultado","tipo":"texto","ejemplo":"procede"},
    {"nombre":"fundamento","tipo":"texto","ejemplo":"Se verificó tu identidad y no hay obligación que impida cancelar tus datos."},
    {"nombre":"sistemas","tipo":"texto","ejemplo":"Personas: anonimizado. Facturación: 3 comprobantes conservados por obligación legal."}]',
  false
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
