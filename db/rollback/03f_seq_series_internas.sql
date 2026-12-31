-- Deja seq como lo dejó 01d_seq. Borra las series de pedidos y compras: antes hay que volver al backend del restaurante
-- que calcula el número desde los documentos guardados.
DELETE FROM seq.serie WHERE tipo IN ('PEDIDO', 'ORDEN_COMPRA');

DROP INDEX seq.ux_serie_interna_sucursal;
ALTER TABLE seq.serie DROP CONSTRAINT ck_serie_interna_ambito;
ALTER TABLE seq.serie DROP CONSTRAINT serie_tipo_check;
ALTER TABLE seq.serie ADD CONSTRAINT serie_tipo_check CHECK (
  tipo IN ('BOLETA', 'FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO', 'TICKET', 'KARDEX', 'EXPEDIENTE', 'HC', 'ESCRITURA'));
