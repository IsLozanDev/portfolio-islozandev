-- 02l · Reportes TR-REP: definiciones declaradas en el manifiesto y la vista del reporte PLAT de referencia (spec 80).
-- PostgreSQL 16. Reversible: rollback/02l_rep.sql.
-- rep.definicion es global (sin tenant_id): la escribe solo el CLI del manifiesto y la API la lee. Cada producto crea
-- las vistas de sus reportes en rep_<producto> con security_invoker = true: la vista corre con los permisos de quien
-- la consulta y aplica la RLS de la tabla base (segunda barrera, TR-RNF-010).

CREATE SCHEMA rep;
CREATE SCHEMA rep_plat;

-- ---------------------------------------------------------------------
-- 1. Definiciones. Una definición retirada del manifiesto queda activo = false: no se borra (el spec 81 la
--    referencia desde sus ejecuciones). huella = SHA-256 de la definición canónica: misma huella, 0 cambios.
-- ---------------------------------------------------------------------
CREATE TABLE rep.definicion (
  codigo             varchar(80)  PRIMARY KEY,
  producto_codigo    varchar(10)  NOT NULL,
  nombre             varchar(100) NOT NULL,
  descripcion        varchar(300),
  vista              varchar(130) NOT NULL,
  alcance            varchar(8)   NOT NULL CHECK (alcance IN ('SUCURSAL','TENANT')),
  permiso            varchar(100) NOT NULL,
  datos_personales   boolean      NOT NULL,
  formatos           text[]       NOT NULL,
  filtros            jsonb        NOT NULL,
  columnas           jsonb        NOT NULL,
  orden              jsonb        NOT NULL,
  huella             varchar(64)  NOT NULL CHECK (huella ~ '^[0-9a-f]{64}$'),
  version_manifiesto varchar(20)  NOT NULL,
  activo             boolean      NOT NULL DEFAULT true,
  actualizado_en     timestamptz  NOT NULL
);

CREATE INDEX ix_definicion_producto ON rep.definicion (producto_codigo);

-- ---------------------------------------------------------------------
-- 2. Reporte PLAT de referencia: comprobantes emitidos, sin datos del adquirente.
-- ---------------------------------------------------------------------
CREATE VIEW rep_plat.comprobantes_emitidos WITH (security_invoker = true) AS
SELECT tenant_id, sucursal_id, fecha_emision, tipo, serie, numero, moneda, estado,
       total_gravado, igv, total
  FROM fe.comprobante;

-- ---------------------------------------------------------------------
-- 3. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres). Sin DELETE: una
--    definición se desactiva.
-- ---------------------------------------------------------------------
REVOKE ALL ON SCHEMA rep, rep_plat FROM PUBLIC;
REVOKE ALL ON rep.definicion, rep_plat.comprobantes_emitidos FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA rep, rep_plat TO %I', current_user);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON rep.definicion TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON rep.definicion FROM %I', current_user);
  EXECUTE format('GRANT SELECT ON rep_plat.comprobantes_emitidos TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA rep, rep_plat FROM anon, authenticated;
    REVOKE ALL ON rep.definicion, rep_plat.comprobantes_emitidos FROM anon, authenticated;
  END IF;
END
$$;
