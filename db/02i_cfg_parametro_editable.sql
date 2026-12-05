-- 02i · Parámetros TR-CFG: definiciones que el cliente no puede cambiar (spec 61). PostgreSQL 16.
-- Reversible: rollback/02i_cfg_parametro_editable.sql.
-- Una definición con editable = false solo vale por su defecto: cfg.valor ignora sus valores por nivel. Las filas
-- guardadas no se borran; quedan sin efecto, igual que un nivel más específico que alcance_maximo.

ALTER TABLE cfg.parametro_def ADD COLUMN editable boolean NOT NULL DEFAULT true;

-- Misma firma y mismas reglas que en 01c_cfg; los niveles solo cuentan si la definición es editable.
CREATE OR REPLACE FUNCTION cfg.valor(p_codigo varchar, p_tenant uuid, p_empresa uuid DEFAULT NULL, p_sucursal uuid DEFAULT NULL)
RETURNS TABLE (valor jsonb, origen varchar)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH d AS (
    SELECT def.codigo, def.valor_defecto, def.alcance_maximo, def.editable
      FROM cfg.parametro_def def
     WHERE def.codigo = p_codigo
       AND p_tenant = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  ), s AS (
    SELECT su.id, su.empresa_id FROM org.sucursal su WHERE su.tenant_id = p_tenant AND su.id = p_sucursal
  ), niveles AS (
    SELECT v.valor, v.alcance::varchar AS origen,
           CASE v.alcance WHEN 'SUCURSAL' THEN 1 WHEN 'EMPRESA' THEN 2 ELSE 3 END AS orden
      FROM cfg.parametro_valor v
      JOIN d ON d.codigo = v.codigo AND d.editable
     WHERE v.tenant_id = p_tenant
       AND (   v.alcance = 'TENANT'
            OR (v.alcance = 'EMPRESA' AND d.alcance_maximo IN ('EMPRESA', 'SUCURSAL')
                AND v.empresa_id = COALESCE(p_empresa, (SELECT s.empresa_id FROM s)))
            OR (v.alcance = 'SUCURSAL' AND d.alcance_maximo = 'SUCURSAL'
                AND v.sucursal_id = (SELECT s.id FROM s)))
    UNION ALL
    SELECT d.valor_defecto, 'DEFECTO', 4 FROM d
  )
  SELECT n.valor, n.origen FROM niveles n ORDER BY n.orden LIMIT 1;
$$;
