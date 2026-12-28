-- 03b · Contrato de SazónPOS: roles del usuario (spec SP-07). PostgreSQL 16. Reversible: rollback/03b_contrato_rest_roles.sql.
-- El token de Supabase no lleva roles (ADR-32) y los controladores del restaurante usan @Roles hasta SP-11, que retira
-- esta función. Guía: docs/ops/contrato-bd-producto.md.

-- PostgreSQL 16: ALTER ... OWNER TO exige poder hacer SET ROLE al dueño nuevo, y CREATE del dueño en el esquema.
DO $$
BEGIN
  EXECUTE format('GRANT contrato_rest_dueno TO %I', current_user);
END
$$;
GRANT CREATE ON SCHEMA contrato_rest TO contrato_rest_dueno;

-- Mismas condiciones que seg.permisos_efectivos. Una asignación de unidad cuenta para la sucursal de esa unidad.
-- Solo roles predefinidos: el código de un rol propio lo elige el tenant y podría imitar al de administrador.
CREATE FUNCTION contrato_rest.roles_usuario(p_usuario uuid)
RETURNS TABLE (sucursal_id uuid, rol_codigo varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET timezone = 'America/Lima' AS $$
  WITH tenant AS (
    SELECT su.tenant_id AS id
      FROM org.suscripcion su
     WHERE su.tenant_id = contrato_rest.tenant_actual()
       AND su.producto_codigo = 'REST'
       AND su.estado IN ('PRUEBA', 'ACTIVA')
       AND (su.vigente_hasta IS NULL OR su.vigente_hasta >= current_date)
  ), ambito AS (
    SELECT t.id AS tenant_id, s.sucursal_id, unidad.id AS unidad_id
      FROM tenant t
     CROSS JOIN LATERAL seg.sucursales_accesibles(p_usuario, t.id) s
     CROSS JOIN LATERAL (
       SELECT NULL::uuid AS id
       UNION ALL
       SELECT uo.id FROM org.unidad_operativa uo
        WHERE uo.tenant_id = t.id AND uo.sucursal_id = s.sucursal_id AND uo.activo
     ) unidad
  ), asignado AS (
    SELECT DISTINCT a.tenant_id, a.sucursal_id, aa.rol_id, aa.perfil_id
      FROM ambito a
     CROSS JOIN LATERAL seg.asignaciones_aplicables(p_usuario, a.tenant_id, a.sucursal_id, a.unidad_id) aa
  )
  SELECT DISTINCT a.sucursal_id, r.codigo
    FROM asignado a
    LEFT JOIN seg.perfil pf ON pf.id = a.perfil_id AND (pf.tenant_id IS NULL OR pf.tenant_id = a.tenant_id)
    LEFT JOIN seg.perfil_rol pr ON pr.perfil_id = pf.id
    JOIN seg.rol r ON r.id = COALESCE(a.rol_id, pr.rol_id)
   WHERE r.tenant_id IS NULL
     AND r.producto_codigo = 'REST'
     AND r.activo AND NOT r.obsoleto
   ORDER BY a.sucursal_id, r.codigo;
$$;

ALTER FUNCTION contrato_rest.roles_usuario(uuid) OWNER TO contrato_rest_dueno;

-- Solo hacía falta para ALTER FUNCTION ... OWNER TO.
REVOKE CREATE ON SCHEMA contrato_rest FROM contrato_rest_dueno;

REVOKE EXECUTE ON FUNCTION contrato_rest.roles_usuario(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contrato_rest.roles_usuario(uuid) TO sazonpos_app;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de Supabase no
-- existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION contrato_rest.roles_usuario(uuid) FROM anon, authenticated;
  END IF;
END
$$;
