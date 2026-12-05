-- Deja la base como estaba antes de 02l_rep: los esquemas rep y rep_plat no existían.
-- Las vistas de reporte de los productos van en sus propias migraciones y se revierten antes que esta.
DROP VIEW rep_plat.comprobantes_emitidos;
DROP TABLE rep.definicion;
DROP SCHEMA rep_plat;
DROP SCHEMA rep;
