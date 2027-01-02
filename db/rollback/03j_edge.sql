-- Deja la base como antes de 03j_edge: el esquema edge no existía. Borra los agentes y sus códigos: los equipos
-- enrolados dejan de conectarse y, al volver a subir la migración, se enrolan otra vez. El rol org_lector es del clúster.
DROP FUNCTION edge.agente_para_conexion(uuid);
DROP FUNCTION edge.codigo_por_hash(text);
DROP TABLE edge.codigo_activacion;
DROP TABLE edge.agente;
DROP SCHEMA edge;
