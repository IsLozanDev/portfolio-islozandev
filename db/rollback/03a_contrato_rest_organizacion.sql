-- Deja contrato_rest como lo dejó 02z_contrato_rest.sql: nueve funciones públicas y org_lector sin acceso al esquema.
DROP FUNCTION contrato_rest.contexto_sucursal(uuid);
DROP FUNCTION contrato_rest.cajas_sucursal(uuid);
REVOKE ALL ON SCHEMA contrato_rest FROM org_lector;
