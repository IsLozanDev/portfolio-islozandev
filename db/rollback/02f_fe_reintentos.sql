-- Deja fe como lo dejó 02e_fe_entrega. Se niega si hay reintentos PENDIENTE: son comprobantes que el worker aún debe
-- enviar a SUNAT y quedarían sin calendario. FORCE ROW LEVEL SECURITY se quita para contar los de todos los tenants;
-- la tabla se borra después.
ALTER TABLE fe.reintento_envio NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.reintento_envio WHERE estado = 'PENDIENTE') THEN
    RAISE EXCEPTION 'Hay reintentos PENDIENTE en fe.reintento_envio: no se revierte 02f_fe_reintentos con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;

DROP FUNCTION fe.reintentos_conteo();
DROP FUNCTION fe.reintentos_por_alertar(timestamptz, integer);
DROP FUNCTION fe.reintentos_debidos(timestamptz, integer);
DROP TABLE fe.reintento_envio;
DROP FUNCTION fe.proteger_reintento_envio();
