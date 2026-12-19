-- 02t · Registro de esquemas de evento TR-EVT (spec 72, TR-RF-094 y TR-RNF-117). PostgreSQL 16.
-- Reversible: rollback/02t_sync_esquemas.sql.
-- Catálogo global: sin tenant_id ni RLS por tenant. Lo escriben el CLI eventos:registrar y el arranque del worker.

-- ---------------------------------------------------------------------
-- 1. Versiones de esquema por tipo de evento. Solo inserción: una versión registrada no cambia.
-- ---------------------------------------------------------------------
CREATE TABLE sync.esquema_evento (
  event_type     varchar(120) NOT NULL,
  schema_version smallint     NOT NULL CHECK (schema_version >= 1),
  esquema        jsonb        NOT NULL,
  productor      varchar(40)  NOT NULL,
  publico        boolean      NOT NULL DEFAULT false,
  registrado_en  timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (event_type, schema_version)
);

CREATE FUNCTION sync.proteger_esquema_evento() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'sync.esquema_evento es de solo inserción: % no se permite sobre %@%', TG_OP, OLD.event_type, OLD.schema_version
    USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TRIGGER esquema_evento_inmutable
  BEFORE UPDATE OR DELETE ON sync.esquema_evento
  FOR EACH ROW EXECUTE FUNCTION sync.proteger_esquema_evento();

-- ---------------------------------------------------------------------
-- 2. Suscripciones declaradas con @SuscribirEvento. Cada proceso reemplaza solo sus filas al arrancar.
--    consumidor tiene el formato de sync.evento_procesado.consumidor.
-- ---------------------------------------------------------------------
CREATE TABLE sync.suscripcion_evento (
  event_type    varchar(120) NOT NULL,
  consumidor    varchar(40)  NOT NULL CHECK (consumidor ~ '^[a-z][a-z0-9-]{2,39}$'),
  proceso       varchar(20)  NOT NULL CHECK (proceso IN ('api', 'worker')),
  registrado_en timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (event_type, consumidor)
);

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON sync.esquema_evento, sync.suscripcion_evento FROM anon, authenticated;
    REVOKE ALL ON FUNCTION sync.proteger_esquema_evento() FROM anon, authenticated;
  END IF;
END
$$;
