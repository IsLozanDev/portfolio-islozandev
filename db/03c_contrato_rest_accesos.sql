-- 03c · Contrato de SazónPOS: accesos del usuario por sucursal (spec SP-09). PostgreSQL 16.
-- Reversible: rollback/03c_contrato_rest_accesos.sql. Guía: docs/ops/contrato-bd-producto.md.
-- Una sola lectura con sucursales, roles y permisos. A diferencia de roles_usuario y permisos_efectivos, no calla con la
-- suscripción vencida ni con la sucursal inactiva: lo avisa en `operativa`, para que se pueda terminar lo abierto.

-- PostgreSQL 16: ALTER ... OWNER TO exige poder hacer SET ROLE al dueño nuevo, y CREATE del dueño en el esquema.
DO $$
BEGIN
  EXECUTE format('GRANT contrato_rest_dueno TO %I', current_user);
END
$$;
GRANT CREATE ON SCHEMA contrato_rest TO contrato_rest_dueno;

-- `asignado` repite las condiciones de seg.asignaciones_aplicables sin exigir la sucursal activa. La prueba compara el
-- resultado con roles_usuario y permisos_efectivos: si seg cambia sus condiciones, falla.
CREATE FUNCTION contrato_rest.accesos_usuario(p_usuario uuid)
RETURNS TABLE (sucursal_id uuid, operativa boolean, roles varchar[], permisos varchar[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET timezone = 'America/Lima' AS $$
  WITH suscripcion AS (
    SELECT su.tenant_id,
           su.estado IN ('PRUEBA', 'ACTIVA') AND (su.vigente_hasta IS NULL OR su.vigente_hasta >= current_date) AS vigente
      FROM org.suscripcion su
     WHERE su.tenant_id = contrato_rest.tenant_actual()
       AND su.producto_codigo = 'REST'
  ), asignado AS (
    SELECT DISTINCT s.tenant_id, s.id AS sucursal_id, s.activo AND su.vigente AS operativa, a.rol_id, a.perfil_id
      FROM suscripcion su
      JOIN seg.asignacion a ON a.tenant_id = su.tenant_id
      JOIN seg.membresia m ON m.tenant_id = a.tenant_id AND m.id = a.membresia_id
      JOIN seg.usuario u ON u.id = m.usuario_id
      JOIN org.sucursal s ON s.tenant_id = a.tenant_id
     WHERE m.usuario_id = p_usuario
       AND m.estado = 'ACTIVO' AND (m.hasta IS NULL OR m.hasta > now())
       AND u.estado = 'ACTIVO'
       AND a.revocada_en IS NULL
       AND current_date BETWEEN a.vigente_desde AND COALESCE(a.vigente_hasta, 'infinity'::date)
       AND (   a.alcance = 'TENANT'
            OR (a.alcance = 'EMPRESA'  AND a.empresa_id = s.empresa_id)
            OR (a.alcance = 'SUCURSAL' AND a.sucursal_id = s.id)
            OR (a.alcance = 'UNIDAD'
                AND EXISTS (SELECT 1 FROM org.unidad_operativa uo
                             WHERE uo.tenant_id = a.tenant_id AND uo.id = a.unidad_id
                               AND uo.sucursal_id = s.id AND uo.activo)))
  ), rol_asignado AS (
    SELECT DISTINCT a.sucursal_id, r.id AS rol_id, r.codigo,
           r.tenant_id IS NULL AND r.producto_codigo = 'REST' AS es_predefinido_rest
      FROM asignado a
      LEFT JOIN seg.perfil pf ON pf.id = a.perfil_id AND (pf.tenant_id IS NULL OR pf.tenant_id = a.tenant_id)
      LEFT JOIN seg.perfil_rol pr ON pr.perfil_id = pf.id
      JOIN seg.rol r ON r.id = COALESCE(a.rol_id, pr.rol_id)
     WHERE r.activo AND NOT r.obsoleto
       AND (r.tenant_id IS NULL OR r.tenant_id = a.tenant_id)
  )
  SELECT sucursal.sucursal_id, sucursal.operativa,
         ARRAY(SELECT DISTINCT ra.codigo
                 FROM rol_asignado ra
                WHERE ra.sucursal_id = sucursal.sucursal_id AND ra.es_predefinido_rest
                ORDER BY ra.codigo),
         ARRAY(SELECT DISTINCT p.codigo
                 FROM rol_asignado ra
                 JOIN seg.rol_permiso rp ON rp.rol_id = ra.rol_id
                 JOIN seg.permiso p ON p.codigo = rp.permiso_codigo
                WHERE ra.sucursal_id = sucursal.sucursal_id AND p.producto_codigo = 'REST' AND NOT p.obsoleto
                ORDER BY p.codigo)
    FROM (SELECT DISTINCT a.sucursal_id, a.operativa FROM asignado a) sucursal
   ORDER BY sucursal.sucursal_id;
$$;

ALTER FUNCTION contrato_rest.accesos_usuario(uuid) OWNER TO contrato_rest_dueno;

-- Solo hacía falta para ALTER FUNCTION ... OWNER TO.
REVOKE CREATE ON SCHEMA contrato_rest FROM contrato_rest_dueno;

REVOKE EXECUTE ON FUNCTION contrato_rest.accesos_usuario(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contrato_rest.accesos_usuario(uuid) TO sazonpos_app;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de Supabase no
-- existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION contrato_rest.accesos_usuario(uuid) FROM anon, authenticated;
  END IF;
END
$$;
