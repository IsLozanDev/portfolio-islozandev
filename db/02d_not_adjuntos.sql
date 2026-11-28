-- 02d · Notificaciones TR-NOT: adjuntos del mensaje y plantilla base CPE_EMITIDO (spec 59). PostgreSQL 16.
-- Reversible: rollback/02d_not_adjuntos.sql.
-- Un adjunto es una referencia a un archivo de TR-ARC: los bytes no se copian en ntf; el worker los lee de ARC al
-- enviar. archivo_id no lleva FK hacia arc (TR-RNF-119).

-- ---------------------------------------------------------------------
-- 1. Adjuntos del mensaje, en orden. Se guardan en la misma transacción que el mensaje.
-- ---------------------------------------------------------------------
CREATE TABLE ntf.mensaje_adjunto (
  mensaje_id  uuid         NOT NULL REFERENCES ntf.mensaje(id),
  orden       smallint     NOT NULL CHECK (orden >= 1),
  tenant_id   uuid         NOT NULL,
  archivo_id  uuid         NOT NULL,
  nombre      varchar(150) NOT NULL CHECK (char_length(nombre) >= 1),
  mime        varchar(100) NOT NULL CHECK (char_length(mime) >= 1),
  PRIMARY KEY (mensaje_id, orden)
);

-- ---------------------------------------------------------------------
-- 2. Solo inserción: el adjunto es parte del mensaje ya renderizado y no cambia.
-- ---------------------------------------------------------------------
CREATE FUNCTION ntf.mensaje_adjunto_solo_insercion() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'ntf.mensaje_adjunto solo admite inserciones' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER mensaje_adjunto_solo_insercion BEFORE UPDATE OR DELETE ON ntf.mensaje_adjunto
  FOR EACH ROW EXECUTE FUNCTION ntf.mensaje_adjunto_solo_insercion();

-- ---------------------------------------------------------------------
-- 3. RLS por app.tenant_id, como ntf.mensaje (01o).
-- ---------------------------------------------------------------------
ALTER TABLE ntf.mensaje_adjunto ENABLE ROW LEVEL SECURITY;
ALTER TABLE ntf.mensaje_adjunto FORCE ROW LEVEL SECURITY;

CREATE POLICY mensaje_adjunto_select ON ntf.mensaje_adjunto FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY mensaje_adjunto_insert ON ntf.mensaje_adjunto FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 4. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON ntf.mensaje_adjunto FROM PUBLIC;
REVOKE ALL ON FUNCTION ntf.mensaje_adjunto_solo_insercion() FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON ntf.mensaje_adjunto TO %I', current_user);
  EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON ntf.mensaje_adjunto FROM %I', current_user);
END
$$;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de
-- Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ntf.mensaje_adjunto FROM anon, authenticated;
    REVOKE ALL ON FUNCTION ntf.mensaje_adjunto_solo_insercion() FROM anon, authenticated;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 5. Semilla: plantilla base CPE_EMITIDO, como 01s. Cada tenant la personaliza con la API del spec 43; las
--    variables son las finales (cambiarlas rompe personalizaciones).
-- ---------------------------------------------------------------------
-- Sin FORCE para que el dueño escriba la fila base (la política de escritura solo deja filas del tenant); se repone enseguida.
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables)
VALUES (
  '59000000-0000-0000-0000-000000000001', NULL, 'CPE_EMITIDO', 'Entrega de comprobante electrónico', 'CORREO', 'es', 1,
  '{{razon_social_emisor}}: {{tipo}} {{serie_numero}}',
  '<p>Hola {{nombre_adquirente}}:</p><p><strong>{{razon_social_emisor}}</strong> te envía tu {{tipo}} {{serie_numero}} del {{fecha_emision}} por {{moneda}} {{total}}.</p><p>Adjuntamos la representación impresa en PDF y el XML firmado aceptado por SUNAT.</p>',
  '[{"nombre":"razon_social_emisor","tipo":"texto","ejemplo":"RESTAURANTE EL SAZON SAC"},
    {"nombre":"tipo","tipo":"texto","ejemplo":"Factura electrónica"},
    {"nombre":"serie_numero","tipo":"texto","ejemplo":"F001-00000100"},
    {"nombre":"total","tipo":"texto","ejemplo":"118.00"},
    {"nombre":"moneda","tipo":"texto","ejemplo":"PEN"},
    {"nombre":"fecha_emision","tipo":"fecha","ejemplo":"28/11/2026"},
    {"nombre":"nombre_adquirente","tipo":"texto","ejemplo":"COMERCIAL ANDINA SAC"}]'
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
