-- 03a · Contrato de SazónPOS: organización (spec SP-06). PostgreSQL 16. Reversible: rollback/03a_contrato_rest_organizacion.sql.
-- El restaurante comparte UUID con su sucursal y cada terminal POS apunta a una unidad CAJA. Guía: docs/ops/contrato-bd-producto.md.

-- PostgreSQL 16: ALTER ... OWNER TO exige poder hacer SET ROLE al dueño nuevo, y CREATE del dueño en el esquema.
DO $$
BEGIN
  EXECUTE format('GRANT org_lector, contrato_rest_dueno TO %I', current_user);
END
$$;
GRANT USAGE, CREATE ON SCHEMA contrato_rest TO org_lector;
GRANT CREATE ON SCHEMA contrato_rest TO contrato_rest_dueno;

-- ---------------------------------------------------------------------
-- 1. Tenant y empresa de una sucursal. Es la única función del contrato que no usa app.tenant_id: sirve para averiguarlo
--    cuando no hay token (carta QR). Dueño org_lector, que ya lee org.sucursal y org.suscripcion de todos los tenants (01a).
--    Vale cualquier estado de la suscripción, como en contrato_rest.tenant_actual().
-- ---------------------------------------------------------------------
CREATE FUNCTION contrato_rest.contexto_sucursal(p_sucursal uuid)
RETURNS TABLE (tenant_id uuid, empresa_id uuid, codigo varchar, codigo_establecimiento_sunat char(4), zona_horaria varchar, activo boolean)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.tenant_id, s.empresa_id, s.codigo, s.codigo_establecimiento_sunat, s.zona_horaria, s.activo
    FROM org.sucursal s
   WHERE s.id = p_sucursal
     AND EXISTS (SELECT 1 FROM org.suscripcion su WHERE su.tenant_id = s.tenant_id AND su.producto_codigo = 'REST');
$$;

-- ---------------------------------------------------------------------
-- 2. Cajas de una sucursal del tenant actual. activo: la caja y su sucursal lo están.
-- ---------------------------------------------------------------------
CREATE FUNCTION contrato_rest.cajas_sucursal(p_sucursal uuid)
RETURNS TABLE (unidad_id uuid, codigo varchar, nombre varchar, activo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id, u.codigo, u.nombre, u.activo AND s.activo
    FROM org.unidad_operativa u
    JOIN org.sucursal s ON s.tenant_id = u.tenant_id AND s.id = u.sucursal_id
   WHERE u.tenant_id = contrato_rest.tenant_actual()
     AND u.sucursal_id = p_sucursal
     AND u.tipo = 'CAJA'
   ORDER BY u.codigo;
$$;

ALTER FUNCTION contrato_rest.contexto_sucursal(uuid) OWNER TO org_lector;
ALTER FUNCTION contrato_rest.cajas_sucursal(uuid) OWNER TO contrato_rest_dueno;

-- Solo hacía falta para ALTER FUNCTION ... OWNER TO.
REVOKE CREATE ON SCHEMA contrato_rest FROM org_lector, contrato_rest_dueno;

REVOKE EXECUTE ON FUNCTION contrato_rest.contexto_sucursal(uuid), contrato_rest.cajas_sucursal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contrato_rest.contexto_sucursal(uuid), contrato_rest.cajas_sucursal(uuid) TO sazonpos_app;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de Supabase no
-- existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION contrato_rest.contexto_sucursal(uuid), contrato_rest.cajas_sucursal(uuid) FROM anon, authenticated;
  END IF;
END
$$;
