-- Deja fe.comprobante como lo dejaron 01u y 01x. Se niega si hay notas: son documentos tributarios emitidos.
-- FORCE ROW LEVEL SECURITY se quita para contar las de todos los tenants y se repone antes de seguir.
ALTER TABLE fe.comprobante NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fe.comprobante WHERE tipo IN ('07','08')) THEN
    RAISE EXCEPTION 'Hay notas de crédito o de débito emitidas: no se puede revertir 02c_fe_notas'
      USING ERRCODE = 'object_in_use';
  END IF;
END
$$;
ALTER TABLE fe.comprobante FORCE ROW LEVEL SECURITY;

DROP INDEX fe.ix_comprobante_origen;

ALTER TABLE fe.comprobante
  DROP CONSTRAINT ck_comprobante_motivo,
  DROP CONSTRAINT ck_comprobante_nota,
  DROP CONSTRAINT fk_comprobante_origen,
  DROP COLUMN motivo_nota,
  DROP COLUMN tipo_nota,
  DROP COLUMN comprobante_origen_id,
  DROP CONSTRAINT ck_comprobante_serie,
  DROP CONSTRAINT ck_comprobante_tipo;

-- Los CHECK de 01u, con sus nombres.
ALTER TABLE fe.comprobante
  ADD CONSTRAINT comprobante_tipo_check CHECK (tipo IN ('01','03')),
  ADD CONSTRAINT ck_comprobante_serie CHECK ((tipo = '01' AND serie ~ '^F[A-Z0-9]{3}$') OR (tipo = '03' AND serie ~ '^B[A-Z0-9]{3}$'));
