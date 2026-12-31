-- Deja TASA_IGV como lo dejó 01u_fe_comprobante. Desde el 2027-01-01, los emisores con régimen reducido no podrán emitir.
DELETE FROM cat.catalogo_item WHERE id = 'ca700000-0000-0000-0021-000000000003';
