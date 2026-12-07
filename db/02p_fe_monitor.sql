-- 02p · Facturación electrónica TR-FE: índices del monitor de comprobantes (spec 57, TR-RF-063). PostgreSQL 16.
-- Reversible: rollback/02p_fe_monitor.sql.
-- La lista y los totales del monitor filtran por tenant y rango de fecha de emisión (obligatorio, hasta 92 días), con
-- estado o sucursal opcionales, y ordenan por fecha de emisión descendente (TR-RNF-002).

CREATE INDEX ix_comprobante_monitor ON fe.comprobante (tenant_id, fecha_emision, estado);
CREATE INDEX ix_comprobante_monitor_sucursal ON fe.comprobante (tenant_id, sucursal_id, fecha_emision);
