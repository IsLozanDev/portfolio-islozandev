-- Deja fe.comprobante sin el tipo de cambio (spec 119). Se niega si un comprobante ya lo tiene: es dato de un
-- documento tributario emitido. FORCE ROW LEVEL SECURITY se quita para contar los de todos los tenants y se repone.
ALTER TABLE fe.comprobante NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.comprobante WHERE tipo_cambio IS NOT NULL) THEN
    RAISE EXCEPTION 'Hay comprobantes emitidos con tipo de cambio: no se puede revertir 02r_fe_tipo_cambio'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;
ALTER TABLE fe.comprobante FORCE ROW LEVEL SECURITY;

ALTER TABLE fe.comprobante
  DROP CONSTRAINT ck_comprobante_tipo_cambio_moneda,
  DROP CONSTRAINT ck_comprobante_tipo_cambio_positivo,
  DROP COLUMN tipo_cambio;
