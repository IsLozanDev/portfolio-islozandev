-- 02o · Auditoría TR-AUD: incidentes de seguridad de datos con plazo de 48 h para la ANPD (spec 63, TR-RF-091,
-- TR-RN-048). PostgreSQL 16. Reversible: rollback/02o_aud_incidentes.sql.
-- El incidente es de la plataforma: vive en el tenant operador y afecta a uno o varios tenants (aud.incidente_tenant).
-- Las alertas de 24, 40 y 48 h salen una sola vez por umbral (aud.alerta_incidente). El código INC-AAAA-NNNN sale de
-- un contador por tenant y año. Siembra las plantillas base INCIDENTE_REGISTRADO e INCIDENTE_POR_VENCER.

-- ---------------------------------------------------------------------
-- 1. Plazo. 48 h corridas: sumar horas no depende de la zona horaria, así que la función es inmutable de verdad
--    (el operador timestamptz + interval es STABLE por los días y meses) y sirve para la columna generada.
-- ---------------------------------------------------------------------
CREATE FUNCTION aud.vencimiento_notificacion(p_conocimiento timestamptz) RETURNS timestamptz
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT p_conocimiento + interval '48 hours';
$$;

-- ---------------------------------------------------------------------
-- 2. Incidente. fecha_conocimiento es nula solo en BORRADOR y DESCARTADO: ahí el plazo no corre.
-- ---------------------------------------------------------------------
CREATE TABLE aud.incidente (
  id                    uuid          PRIMARY KEY,
  tenant_id             uuid          NOT NULL,
  codigo                varchar(13)   NOT NULL CHECK (codigo ~ '^INC-[0-9]{4}-[0-9]{4}$'),
  origen                varchar(10)   NOT NULL CHECK (origen IN ('MANUAL', 'INTEGRIDAD')),
  -- event_id de aud.integridad.rota: una rotura, un borrador.
  evento_origen_id      uuid          NULL,
  fecha_conocimiento    timestamptz   NULL,
  descripcion           varchar(4000) NOT NULL CHECK (char_length(btrim(descripcion)) >= 1),
  categorias_datos      text[]        NOT NULL DEFAULT '{}',
  titulares_estimados   integer       NULL CHECK (titulares_estimados >= 0),
  medidas               varchar(4000) NULL,
  estado                varchar(25)   NOT NULL CHECK (estado IN
                          ('BORRADOR', 'ABIERTO', 'DESCARTADO', 'NOTIFICADO', 'NOTIFICADO_FUERA_DE_PLAZO', 'CERRADO')),
  vence_en              timestamptz   GENERATED ALWAYS AS (aud.vencimiento_notificacion(fecha_conocimiento)) STORED,
  notificado_anpd_en    timestamptz   NULL,
  justificacion_tardia  varchar(2000) NULL,
  motivo_descarte       varchar(2000) NULL,
  -- Nulo cuando lo abrió el sistema (origen INTEGRIDAD).
  registrado_por        uuid          NULL,
  creado_en             timestamptz   NOT NULL DEFAULT now(),
  modificado_en         timestamptz   NULL,
  version               integer       NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT ux_incidente_codigo UNIQUE (tenant_id, codigo),
  CONSTRAINT ux_incidente_evento_origen UNIQUE (evento_origen_id),
  CONSTRAINT ck_incidente_origen CHECK ((origen = 'INTEGRIDAD') = (evento_origen_id IS NOT NULL)),
  CONSTRAINT ck_incidente_conocimiento CHECK (estado IN ('BORRADOR', 'DESCARTADO') OR fecha_conocimiento IS NOT NULL),
  CONSTRAINT ck_incidente_notificado CHECK (
    estado NOT IN ('NOTIFICADO', 'NOTIFICADO_FUERA_DE_PLAZO', 'CERRADO') OR notificado_anpd_en IS NOT NULL),
  CONSTRAINT ck_incidente_justificacion CHECK (estado <> 'NOTIFICADO_FUERA_DE_PLAZO' OR justificacion_tardia IS NOT NULL),
  CONSTRAINT ck_incidente_descarte CHECK (estado <> 'DESCARTADO' OR motivo_descarte IS NOT NULL)
);
CREATE INDEX ix_incidente_estado_vence ON aud.incidente (tenant_id, estado, vence_en);

-- Tenants afectados. tenant_id es el del incidente (el operador): la RLS va por él, no por el afectado.
CREATE TABLE aud.incidente_tenant (
  incidente_id        uuid NOT NULL REFERENCES aud.incidente (id),
  tenant_afectado_id  uuid NOT NULL REFERENCES org.tenant (id),
  tenant_id           uuid NOT NULL,
  PRIMARY KEY (incidente_id, tenant_afectado_id)
);

-- Una fila por umbral emitido: la PK es la garantía de una sola alerta aunque corran dos workers.
CREATE TABLE aud.alerta_incidente (
  incidente_id  uuid        NOT NULL REFERENCES aud.incidente (id),
  umbral_horas  smallint    NOT NULL CHECK (umbral_horas IN (24, 40, 48)),
  emitida_en    timestamptz NOT NULL,
  tenant_id     uuid        NOT NULL,
  PRIMARY KEY (incidente_id, umbral_horas)
);

-- Último número de INC-AAAA-NNNN por tenant y año; se toma con FOR UPDATE en la transacción del registro.
CREATE TABLE aud.contador_incidente (
  tenant_id  uuid     NOT NULL,
  anio       smallint NOT NULL CHECK (anio BETWEEN 2000 AND 9999),
  ultimo     integer  NOT NULL CHECK (ultimo BETWEEN 0 AND 9999),
  PRIMARY KEY (tenant_id, anio)
);

-- ---------------------------------------------------------------------
-- 3. RLS por app.tenant_id. Sin DELETE: un incidente se descarta o se cierra, no se borra.
-- ---------------------------------------------------------------------
ALTER TABLE aud.incidente ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.incidente FORCE ROW LEVEL SECURITY;
ALTER TABLE aud.incidente_tenant ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.incidente_tenant FORCE ROW LEVEL SECURITY;
ALTER TABLE aud.alerta_incidente ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.alerta_incidente FORCE ROW LEVEL SECURITY;
ALTER TABLE aud.contador_incidente ENABLE ROW LEVEL SECURITY;
ALTER TABLE aud.contador_incidente FORCE ROW LEVEL SECURITY;

CREATE POLICY incidente_select ON aud.incidente FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY incidente_insert ON aud.incidente FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY incidente_update ON aud.incidente FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY incidente_tenant_select ON aud.incidente_tenant FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY incidente_tenant_insert ON aud.incidente_tenant FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY alerta_incidente_select ON aud.alerta_incidente FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY alerta_incidente_insert ON aud.alerta_incidente FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY contador_incidente_select ON aud.contador_incidente FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY contador_incidente_insert ON aud.contador_incidente FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY contador_incidente_update ON aud.contador_incidente FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 4. Control de plazos entre tenants: incidentes ABIERTO que cruzaron un umbral sin su alerta. Devuelve solo
--    (tenant_id, incidente_id, umbral_horas); el worker relee cada incidente con el contexto de su tenant y la RLS.
--    Dueño org_lector, como fe.reintentos_por_alertar (02f). Los umbrales son UMBRALES_ALERTA_HORAS del dominio.
-- ---------------------------------------------------------------------
GRANT USAGE, CREATE ON SCHEMA aud TO org_lector;
GRANT SELECT ON aud.incidente, aud.alerta_incidente TO org_lector;
CREATE POLICY incidente_lector ON aud.incidente FOR SELECT TO org_lector USING (true);
CREATE POLICY alerta_incidente_lector ON aud.alerta_incidente FOR SELECT TO org_lector USING (true);

CREATE FUNCTION aud.incidentes_por_alertar(p_ahora timestamptz, p_limite integer)
RETURNS TABLE (tenant_id uuid, incidente_id uuid, umbral_horas integer)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = aud, pg_temp AS $$
  SELECT i.tenant_id, i.id, u.horas
    FROM aud.incidente i
   CROSS JOIN (VALUES (24), (40), (48)) AS u (horas)
   WHERE i.estado = 'ABIERTO'
     AND i.fecha_conocimiento + make_interval(hours => u.horas) <= p_ahora
     AND NOT EXISTS (SELECT 1 FROM aud.alerta_incidente a WHERE a.incidente_id = i.id AND a.umbral_horas = u.horas)
   ORDER BY i.fecha_conocimiento, u.horas
   LIMIT p_limite;
$$;

ALTER FUNCTION aud.incidentes_por_alertar(timestamptz, integer) OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION aud.incidentes_por_alertar(timestamptz, integer) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 5. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON aud.incidente, aud.incidente_tenant, aud.alerta_incidente, aud.contador_incidente FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON aud.incidente, aud.contador_incidente TO %I', current_user);
  EXECUTE format('GRANT SELECT, INSERT ON aud.incidente_tenant, aud.alerta_incidente TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON aud.incidente, aud.incidente_tenant, aud.alerta_incidente, aud.contador_incidente FROM %I', current_user);
  EXECUTE format('REVOKE UPDATE ON aud.incidente_tenant, aud.alerta_incidente FROM %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION aud.incidentes_por_alertar(timestamptz, integer) TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON aud.incidente, aud.incidente_tenant, aud.alerta_incidente, aud.contador_incidente FROM anon, authenticated;
    REVOKE ALL ON FUNCTION aud.vencimiento_notificacion(timestamptz) FROM anon, authenticated;
    REVOKE ALL ON FUNCTION aud.incidentes_por_alertar(timestamptz, integer) FROM anon, authenticated;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 6. Plantillas base de los avisos (TR-NOT). No personalizables, como INTEGRIDAD_ROTA: van a la operación de la
--    plataforma y a los propietarios de los tenants afectados con un texto de cumplimiento. Ninguna variable lleva la
--    descripción, las medidas ni datos personales (TR-RNF-026).
--    Sin FORCE para que el dueño escriba las filas base (la política de escritura solo deja filas del tenant).
-- ---------------------------------------------------------------------
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables, personalizable)
VALUES
(
  '63000000-0000-0000-0000-000000000001', NULL, 'INCIDENTE_REGISTRADO', 'Aviso de incidente de seguridad de datos registrado', 'CORREO', 'es', 1,
  'Incidente de seguridad de datos {{codigo}} registrado',
  '<p>Hola:</p><p>Se registró el incidente de seguridad de datos <strong>{{codigo}}</strong>, que afecta a {{tenants_afectados}} cuenta(s) de la plataforma.</p><p>El plazo para notificarlo a la Autoridad Nacional de Protección de Datos Personales vence el {{vence_en}} (hora de Perú).</p>',
  '[{"nombre":"codigo","tipo":"texto","ejemplo":"INC-2026-0001"},
    {"nombre":"tenants_afectados","tipo":"numero","ejemplo":"1"},
    {"nombre":"vence_en","tipo":"texto","ejemplo":"12/10/2026 09:00"}]',
  false
),
(
  '63000000-0000-0000-0000-000000000002', NULL, 'INCIDENTE_POR_VENCER', 'Alerta de plazo de notificación de un incidente a la ANPD', 'CORREO', 'es', 1,
  '{{codigo}}: {{aviso}}',
  '<p><strong>{{aviso}}</strong>.</p><p>Incidente: {{codigo}}. El plazo de 48 horas para notificarlo a la ANPD vence el {{vence_en}} (hora de Perú).</p><p>Registra la notificación en la consola apenas la presentes.</p>',
  '[{"nombre":"codigo","tipo":"texto","ejemplo":"INC-2026-0001"},
    {"nombre":"aviso","tipo":"texto","ejemplo":"Quedan 8 horas para notificar a la ANPD"},
    {"nombre":"vence_en","tipo":"texto","ejemplo":"12/10/2026 09:00"}]',
  false
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
