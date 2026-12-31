-- Deja contrato_rest como lo dejó 03e_contrato_rest_usuarios.sql: trece funciones públicas. Conserva las series creadas.
DROP FUNCTION contrato_rest.tasa_igv(uuid, date);
DROP FUNCTION contrato_rest.siguiente_numero_sucursal(uuid, varchar);
DROP FUNCTION contrato_rest.crear_series_sucursal(uuid, uuid, bigint, bigint);
DROP FUNCTION contrato_rest.crear_serie_interna(uuid, uuid, uuid, uuid, varchar, varchar, varchar, bigint);
DROP FUNCTION contrato_rest.codigo_serie_libre(uuid, uuid, varchar, varchar);

REVOKE INSERT ON seq.serie FROM contrato_rest_dueno;
REVOKE SELECT (tenant_id, empresa_id, regimen_igv) ON fe.emisor FROM contrato_rest_dueno;
REVOKE USAGE ON SCHEMA fe FROM contrato_rest_dueno;
