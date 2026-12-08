-- 02r · Facturación electrónica TR-FE: tipo de cambio del comprobante en moneda extranjera (spec 119, TR-RF-064).
-- PostgreSQL 16. Reversible: rollback/02r_fe_tipo_cambio.sql.
-- El registro de ventas (RVIE, campo 28) pide el tipo de cambio de cada comprobante que no está en soles. Desde aquí la
-- emisión en USD lo exige (lo valida el dominio); la columna queda nula para no invalidar los USD ya emitidos.
-- No entra en las columnas mutables de fe.proteger_comprobante: se escribe al insertar y no cambia (TR-RN-022).
-- La consulta del periodo (tenant, empresa, rango de fecha de emisión y estados) la sirve ix_comprobante_monitor
-- (02p): no se agrega índice; la prueba lo verifica con EXPLAIN.

ALTER TABLE fe.comprobante ADD COLUMN tipo_cambio numeric(10,3);

ALTER TABLE fe.comprobante
  ADD CONSTRAINT ck_comprobante_tipo_cambio_positivo CHECK (tipo_cambio IS NULL OR tipo_cambio > 0),
  ADD CONSTRAINT ck_comprobante_tipo_cambio_moneda CHECK (moneda <> 'PEN' OR tipo_cambio IS NULL);
