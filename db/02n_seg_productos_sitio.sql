-- 02n · Nombres de los productos con sitio público (spec 83b). PostgreSQL 16.
-- Reversible: rollback/02n_seg_productos_sitio.sql.
-- cms devuelve el nombre del producto de seg.producto, pero REST y PSI aún no tienen manifiesto que los declare.
-- Si su manifiesto ya se aplicó, el nombre es suyo: ON CONFLICT no lo pisa, y el manifiesto pisa este al aplicarse.

INSERT INTO seg.producto (codigo, nombre) VALUES
  ('REST', 'SazónPOS'),
  ('PSI', 'PsicoAgenda')
ON CONFLICT (codigo) DO NOTHING;
