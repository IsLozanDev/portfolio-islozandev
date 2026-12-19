-- 02s · Auditoría TR-AUD: atención de las solicitudes ARCO por el responsable de datos, con aportes de datos, decisión,
-- prórroga, ejecución y respuesta (spec 65, TR-RF-089, TR-RN-029, TR-RNF-116).
-- PostgreSQL 16. Reversible: rollback/02s_aud_arco_atencion.sql.
-- Amplía aud.solicitud_arco (02q), crea aud.aporte_arco, deja borrar las marcas de aud.alerta_arco al prorrogar y
-- siembra la categoría COMPILADO_ARCO de TR-ARC y las plantillas base ARCO_RESPUESTA, ARCO_IMPROCEDENTE y ARCO_PRORROGA.

-- ---------------------------------------------------------------------
-- 1. Solicitud: lo que el responsable deja al atenderla. Todo nulo hasta que ocurre, salvo `prorrogada`.
--    respondida_en es una fecha en hora de Perú, comparable con vence_en para el cumplimiento mensual.
-- ---------------------------------------------------------------------
ALTER TABLE aud.solicitud_arco
  ADD COLUMN atencion_iniciada_en    timestamptz   NULL,
  ADD COLUMN decision                varchar(16)   NULL CHECK (decision IN ('PROCEDE', 'PROCEDE_PARCIAL', 'IMPROCEDENTE')),
  ADD COLUMN fundamento              varchar(2000) NULL CHECK (char_length(btrim(fundamento)) >= 20),
  ADD COLUMN decidida_en             timestamptz   NULL,
  ADD COLUMN decidida_por            uuid          NULL,
  ADD COLUMN ejecutada_en            timestamptz   NULL,
  ADD COLUMN prorrogada              boolean       NOT NULL DEFAULT false,
  ADD COLUMN prorroga_justificacion  varchar(2000) NULL CHECK (char_length(btrim(prorroga_justificacion)) >= 20),
  ADD COLUMN prorrogada_en           timestamptz   NULL,
  ADD COLUMN vence_original_en       date          NULL,
  ADD COLUMN respondida_en           date          NULL,
  ADD COLUMN compilado_archivo_id    uuid          NULL,
  ADD CONSTRAINT ck_solicitud_arco_decision CHECK ((decision IS NULL) = (fundamento IS NULL)),
  ADD CONSTRAINT ck_solicitud_arco_prorroga CHECK
    (NOT prorrogada OR (prorroga_justificacion IS NOT NULL AND vence_original_en IS NOT NULL)),
  ADD CONSTRAINT ck_solicitud_arco_respuesta CHECK
    (estado NOT IN ('RESPONDIDA', 'IMPROCEDENTE') OR (respondida_en IS NOT NULL AND decision IS NOT NULL));

-- ---------------------------------------------------------------------
-- 2. Aportes: una fila por solicitud y aportante (componente o producto). Los datos del titular quedan en jsonb,
--    protegidos por la RLS; solo el compilado final es un archivo.
-- ---------------------------------------------------------------------
CREATE TABLE aud.aporte_arco (
  solicitud_id  uuid        NOT NULL REFERENCES aud.solicitud_arco (id),
  aportante     varchar(40) NOT NULL CHECK (aportante ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  tenant_id     uuid        NOT NULL,
  estado        varchar(10) NOT NULL CHECK (estado IN ('PENDIENTE', 'APORTADO', 'SIN_DATOS', 'ERROR')),
  datos         jsonb       NULL,
  aportado_en   timestamptz NULL,
  intentos      smallint    NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  PRIMARY KEY (solicitud_id, aportante),
  CONSTRAINT ck_aporte_arco_datos CHECK ((estado = 'APORTADO') = (datos IS NOT NULL))
);

ALTER TABLE aud.aporte_arco ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.aporte_arco FORCE ROW LEVEL SECURITY;

CREATE POLICY aporte_arco_select ON aud.aporte_arco FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY aporte_arco_insert ON aud.aporte_arco FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY aporte_arco_update ON aud.aporte_arco FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 3. Tras la prórroga las alertas de 50 % y 80 % vuelven a salir sobre el tramo nuevo: se borran las marcas de la
--    solicitud. La evidencia de las alertas anteriores está en aud.evento_auditoria; esta tabla solo da idempotencia.
-- ---------------------------------------------------------------------
CREATE POLICY alerta_arco_delete ON aud.alerta_arco FOR DELETE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 4. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON aud.aporte_arco FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON aud.aporte_arco TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON aud.aporte_arco FROM %I', current_user);
  EXECUTE format('GRANT DELETE ON aud.alerta_arco TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON aud.aporte_arco FROM anon, authenticated;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 5. Compilado de un ACCESO en TR-ARC: lo sube el sistema, es JSON y sensible, así que su descarga queda auditada.
--    Admite hasta 50 MB; el correo solo lo adjunta si cabe en los 10 MB de TR-NOT. 01m_arc.sql le quitó INSERT sobre
--    arc.categoria al rol que migra: se le devuelve solo para sembrarla (patrón de 01y, 02m y 02q).
-- ---------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT INSERT ON arc.categoria TO %I', current_user);
  INSERT INTO arc.categoria (codigo, mimes_permitidos, tamano_max_bytes, sensible)
  VALUES ('COMPILADO_ARCO', ARRAY['application/json'], 52428800, true);
  EXECUTE format('REVOKE INSERT ON arc.categoria FROM %I', current_user);
END
$$;

-- ---------------------------------------------------------------------
-- 6. Plantillas base (TR-NOT) para el titular. No personalizables: textos de cumplimiento legal. El fundamento es lo
--    que el responsable le comunica al titular; ninguna variable lleva su documento, nombre ni correo (TR-RNF-026).
--    Sin FORCE para que el dueño escriba las filas base (la política de escritura solo deja filas del tenant).
-- ---------------------------------------------------------------------
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables, personalizable)
VALUES
(
  '65000000-0000-0000-0000-000000000001', NULL, 'ARCO_RESPUESTA', 'Respuesta a una solicitud de derechos ARCO', 'CORREO', 'es', 1,
  'Respuesta a tu solicitud {{numero}}',
  '<p>Hola:</p><p>Atendimos tu solicitud de derechos ARCO <strong>{{numero}}</strong> para ejercer tu derecho de {{derecho}}. Resultado: <strong>{{resultado}}</strong>.</p><p>{{fundamento}}</p><p>{{detalle}}</p>',
  '[{"nombre":"numero","tipo":"texto","ejemplo":"ARCO-2026-00012"},
    {"nombre":"derecho","tipo":"texto","ejemplo":"acceso"},
    {"nombre":"resultado","tipo":"texto","ejemplo":"procede"},
    {"nombre":"fundamento","tipo":"texto","ejemplo":"Se verificó tu identidad y se compilaron tus datos."},
    {"nombre":"detalle","tipo":"texto","ejemplo":"Adjuntamos a este correo el compilado con tus datos personales."}]',
  false
),
(
  '65000000-0000-0000-0000-000000000002', NULL, 'ARCO_IMPROCEDENTE', 'Improcedencia de una solicitud de derechos ARCO', 'CORREO', 'es', 1,
  'Tu solicitud {{numero}} fue declarada improcedente',
  '<p>Hola:</p><p>Revisamos tu solicitud de derechos ARCO <strong>{{numero}}</strong> para ejercer tu derecho de {{derecho}} y la declaramos improcedente por el siguiente fundamento:</p><p>{{fundamento}}</p><p>Si no estás de acuerdo, puedes acudir a la Autoridad Nacional de Protección de Datos Personales.</p>',
  '[{"nombre":"numero","tipo":"texto","ejemplo":"ARCO-2026-00012"},
    {"nombre":"derecho","tipo":"texto","ejemplo":"cancelación"},
    {"nombre":"fundamento","tipo":"texto","ejemplo":"Los datos se conservan por obligación tributaria."}]',
  false
),
(
  '65000000-0000-0000-0000-000000000003', NULL, 'ARCO_PRORROGA', 'Prórroga del plazo de una solicitud de derechos ARCO', 'CORREO', 'es', 1,
  'Ampliamos el plazo de tu solicitud {{numero}}',
  '<p>Hola:</p><p>Ampliamos por única vez el plazo para responder tu solicitud de derechos ARCO <strong>{{numero}}</strong> sobre tu derecho de {{derecho}}.</p><p>El plazo vencía el {{vence_original_en}}; ahora te responderemos a más tardar el {{vence_en}}.</p>',
  '[{"nombre":"numero","tipo":"texto","ejemplo":"ARCO-2026-00012"},
    {"nombre":"derecho","tipo":"texto","ejemplo":"acceso"},
    {"nombre":"vence_original_en","tipo":"texto","ejemplo":"09/11/2026"},
    {"nombre":"vence_en","tipo":"texto","ejemplo":"07/12/2026"}]',
  false
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
