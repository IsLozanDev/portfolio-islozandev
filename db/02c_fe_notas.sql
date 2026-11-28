-- 02c · Facturación electrónica TR-FE: nota de crédito (07) y nota de débito (08) sobre un comprobante aceptado
-- (spec 54). PostgreSQL 16. Reversible: rollback/02c_fe_notas.sql.
-- La nota es un fe.comprobante más, con su origen, el tipo de nota (cat. 09 o 10) y el motivo. El saldo del origen
-- no se guarda: lo calcula la emisión de la nota con la fila del origen bloqueada, así el trigger de un aceptado
-- no se abre (TR-RN-022).

-- ---------------------------------------------------------------------
-- 1. Tipos 07 y 08 y su serie: F o B, como el origen. Que la letra sea la del origen lo valida el dominio.
-- ---------------------------------------------------------------------
ALTER TABLE fe.comprobante
  DROP CONSTRAINT comprobante_tipo_check,
  DROP CONSTRAINT ck_comprobante_serie;

ALTER TABLE fe.comprobante
  ADD CONSTRAINT ck_comprobante_tipo CHECK (tipo IN ('01','03','07','08')),
  ADD CONSTRAINT ck_comprobante_serie CHECK (
    (tipo = '01' AND serie ~ '^F[A-Z0-9]{3}$')
    OR (tipo = '03' AND serie ~ '^B[A-Z0-9]{3}$')
    OR (tipo IN ('07','08') AND serie ~ '^[FB][A-Z0-9]{3}$')
  );

-- ---------------------------------------------------------------------
-- 2. Origen, tipo y motivo de la nota. Solo una nota los tiene, y los tiene todos. No entran en las columnas
--    mutables de fe.proteger_comprobante: se escriben al insertar y no cambian.
-- ---------------------------------------------------------------------
ALTER TABLE fe.comprobante
  ADD COLUMN comprobante_origen_id uuid,
  ADD COLUMN tipo_nota             char(2),
  ADD COLUMN motivo_nota           varchar(250);

ALTER TABLE fe.comprobante
  ADD CONSTRAINT fk_comprobante_origen FOREIGN KEY (comprobante_origen_id) REFERENCES fe.comprobante (id),
  ADD CONSTRAINT ck_comprobante_nota CHECK (
    (tipo IN ('07','08')) = (comprobante_origen_id IS NOT NULL AND tipo_nota IS NOT NULL AND motivo_nota IS NOT NULL)
  ),
  ADD CONSTRAINT ck_comprobante_motivo CHECK (motivo_nota IS NULL OR char_length(motivo_nota) BETWEEN 5 AND 250);

-- Las notas de un origen, para su saldo.
CREATE INDEX ix_comprobante_origen ON fe.comprobante (tenant_id, comprobante_origen_id) WHERE comprobante_origen_id IS NOT NULL;
