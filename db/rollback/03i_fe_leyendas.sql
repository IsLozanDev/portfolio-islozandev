-- Deja fe.comprobante sin las leyendas (spec SP-16). Se niega si un comprobante ya las tiene: son dato de un documento
-- tributario emitido. FORCE ROW LEVEL SECURITY se quita para contar los de todos los tenants y se repone.
ALTER TABLE fe.comprobante NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.comprobante WHERE leyendas <> '{}') THEN
    RAISE EXCEPTION 'Hay comprobantes emitidos con leyendas: no se puede revertir 03i_fe_leyendas'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;
ALTER TABLE fe.comprobante FORCE ROW LEVEL SECURITY;

ALTER TABLE fe.comprobante
  DROP CONSTRAINT ck_comprobante_leyendas,
  DROP COLUMN leyendas;
