-- Prueba de 02n_seg_productos_sitio (spec 83b). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF (SELECT nombre FROM seg.producto WHERE codigo = 'REST') IS DISTINCT FROM 'SazónPOS' THEN
    RAISE EXCEPTION 'REST debía llamarse SazónPOS';
  END IF;
  IF (SELECT nombre FROM seg.producto WHERE codigo = 'PSI') IS DISTINCT FROM 'PsicoAgenda' THEN
    RAISE EXCEPTION 'PSI debía llamarse PsicoAgenda';
  END IF;
END $$;

-- Reaplicarla no pisa el nombre que haya puesto el manifiesto del producto.
UPDATE seg.producto SET nombre = 'SazónPOS Pro' WHERE codigo = 'REST';
INSERT INTO seg.producto (codigo, nombre) VALUES ('REST', 'SazónPOS'), ('PSI', 'PsicoAgenda') ON CONFLICT (codigo) DO NOTHING;
DO $$ BEGIN
  IF (SELECT nombre FROM seg.producto WHERE codigo = 'REST') IS DISTINCT FROM 'SazónPOS Pro' THEN
    RAISE EXCEPTION 'reaplicar 02n no debía pisar el nombre del manifiesto';
  END IF;
END $$;

ROLLBACK;
