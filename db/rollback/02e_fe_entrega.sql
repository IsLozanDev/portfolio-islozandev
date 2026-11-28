-- Deja fe como lo dejó 01z_fe_representacion. Se niega si hay entregas: son la constancia de que el comprobante se
-- mandó al adquirente. FORCE ROW LEVEL SECURITY se quita para contar las de todos los tenants; la tabla se borra después.
ALTER TABLE fe.entrega NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.entrega) THEN
    RAISE EXCEPTION 'Hay entregas registradas en fe.entrega: no se revierte 02e_fe_entrega con ellas'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;

DROP TABLE fe.entrega;
DROP FUNCTION fe.proteger_entrega();
