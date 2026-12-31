-- 03h · Tasa de IGV de restaurantes y hoteles (MYPE) para 2027 (spec SP-13). PostgreSQL 16.
-- Reversible: rollback/03h_cat_tasa_igv_2027.sql.
-- 15 % = IGV 12 % (Ley 32219, art. 4: del 1 de enero al 31 de diciembre de 2027) + IPM 3 % (Ley 32387). SUNAT publica el
-- total de 15 % para 2027. La ley no prevé el régimen después de esa fecha.
-- Va como ítem aparte, `<régimen>_<año>`, porque el código es único en el catálogo: actualizar el de 2026 borraría su
-- tasa. El trigger sube la versión de TASA_IGV y así se invalida la caché de ítems.
INSERT INTO cat.catalogo_item (id, catalogo_id, codigo, nombre, orden, atributos, vigente_desde, vigente_hasta) VALUES
  ('ca700000-0000-0000-0021-000000000003', 'ca700000-0000-0000-0000-000000000021', 'REDUCIDO_RESTAURANTES_2027',
   'Tasa reducida de restaurantes y hoteles (MYPE), 2027', 3, '{"tasa": "0.15"}', '2027-01-01', '2027-12-31');
