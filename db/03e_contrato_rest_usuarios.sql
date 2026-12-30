-- 03e · Contrato de SazónPOS: usuarios con rol en una sucursal (spec SP-12b). PostgreSQL 16.
-- Reversible: rollback/03e_contrato_rest_usuarios.sql. Guía: docs/ops/contrato-bd-producto.md.
-- Solo entrega ids: el nombre y el correo de quien ya ingresó están en la copia local del restaurante.

-- PostgreSQL 16: ALTER ... OWNER TO exige poder hacer SET ROLE al dueño nuevo, y CREATE del dueño en el esquema.
DO $$
BEGIN
  EXECUTE format('GRANT contrato_rest_dueno TO %I', current_user);
END
$$;
GRANT CREATE ON SCHEMA contrato_rest TO contrato_rest_dueno;

-- Consulta accesos_usuario por cada miembro para no repetir las condiciones de seg. Un tenant tiene pocos miembros.
CREATE FUNCTION contrato_rest.usuarios_sucursal(p_sucursal uuid)
RETURNS TABLE (usuario_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET timezone = 'America/Lima' AS $$
  SELECT m.usuario_id
    FROM seg.membresia m
   WHERE m.tenant_id = contrato_rest.tenant_actual()
     AND EXISTS (SELECT 1
                   FROM contrato_rest.accesos_usuario(m.usuario_id) acceso
                  WHERE acceso.sucursal_id = p_sucursal
                    AND cardinality(acceso.roles) > 0)
   GROUP BY m.usuario_id
   ORDER BY m.usuario_id;
$$;

ALTER FUNCTION contrato_rest.usuarios_sucursal(uuid) OWNER TO contrato_rest_dueno;

-- Solo hacía falta para ALTER FUNCTION ... OWNER TO.
REVOKE CREATE ON SCHEMA contrato_rest FROM contrato_rest_dueno;

REVOKE EXECUTE ON FUNCTION contrato_rest.usuarios_sucursal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contrato_rest.usuarios_sucursal(uuid) TO sazonpos_app;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de Supabase no
-- existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION contrato_rest.usuarios_sucursal(uuid) FROM anon, authenticated;
  END IF;
END
$$;
