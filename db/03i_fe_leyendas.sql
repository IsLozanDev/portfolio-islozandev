-- 03i · Facturación electrónica TR-FE: leyendas del catálogo 52 en el comprobante (spec SP-16).
-- PostgreSQL 16. Reversible: rollback/03i_fe_leyendas.sql.
-- Solo las de la Amazonía (Ley 27037): 2001 bienes y 2002 servicios. La 1000 (monto en letras) se calcula al armar el
-- documento y no se guarda. Que haya una línea exonerada lo valida el dominio.
-- No entra en las columnas mutables de fe.proteger_comprobante: se escribe al insertar y no cambia (TR-RN-022).

ALTER TABLE fe.comprobante ADD COLUMN leyendas varchar(4)[] NOT NULL DEFAULT '{}';

ALTER TABLE fe.comprobante
  ADD CONSTRAINT ck_comprobante_leyendas CHECK (leyendas <@ ARRAY['2001', '2002']::varchar(4)[]);
