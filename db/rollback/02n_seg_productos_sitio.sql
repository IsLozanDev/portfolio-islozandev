-- Deja seg.producto como antes de 02n: quita REST y PSI salvo que ya los use su manifiesto (módulos, permisos, roles,
-- parámetros o la marca de manifiesto aplicado), que en ese caso es su dueño.
DELETE FROM seg.producto p
 WHERE p.codigo IN ('REST', 'PSI')
   AND NOT EXISTS (SELECT 1 FROM seg.manifiesto_aplicado m WHERE m.producto_codigo = p.codigo)
   AND NOT EXISTS (SELECT 1 FROM seg.modulo m WHERE m.producto_codigo = p.codigo)
   AND NOT EXISTS (SELECT 1 FROM seg.permiso m WHERE m.producto_codigo = p.codigo)
   AND NOT EXISTS (SELECT 1 FROM seg.rol m WHERE m.producto_codigo = p.codigo)
   AND NOT EXISTS (SELECT 1 FROM cfg.parametro_def m WHERE m.producto_codigo = p.codigo)
   AND NOT EXISTS (SELECT 1 FROM cfg.definiciones_aplicadas m WHERE m.producto_codigo = p.codigo);
