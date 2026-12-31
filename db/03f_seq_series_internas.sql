-- 03f · Series internas de TR-SEQ: pedidos y órdenes de compra por sucursal (spec SP-13). PostgreSQL 16.
-- Reversible: rollback/03f_seq_series_internas.sql.
-- Las crea contrato_rest.crear_series_sucursal (03g), no la API: el producto busca la serie por sucursal, no por su código.

ALTER TABLE seq.serie DROP CONSTRAINT serie_tipo_check;
ALTER TABLE seq.serie ADD CONSTRAINT serie_tipo_check CHECK (
  tipo IN ('BOLETA', 'FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO', 'TICKET', 'KARDEX', 'EXPEDIENTE', 'HC', 'ESCRITURA',
           'PEDIDO', 'ORDEN_COMPRA'));

ALTER TABLE seq.serie ADD CONSTRAINT ck_serie_interna_ambito CHECK (
  tipo NOT IN ('PEDIDO', 'ORDEN_COMPRA') OR (sucursal_id IS NOT NULL AND unidad_id IS NULL));

-- Con dos series del mismo tipo en una sucursal, su numeración sería ambigua.
CREATE UNIQUE INDEX ux_serie_interna_sucursal ON seq.serie (tenant_id, sucursal_id, tipo)
  WHERE tipo IN ('PEDIDO', 'ORDEN_COMPRA');
