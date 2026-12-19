-- Prueba de 02t_sync_esquemas (spec 72). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Corre como superusuario: revisa que sync.esquema_evento es de solo inserción, sus restricciones,
-- las de sync.suscripcion_evento y que anon y authenticated no acceden. Todo en una transacción que se revierte.

BEGIN;

CREATE SCHEMA sync_esquemas_test;
CREATE FUNCTION sync_esquemas_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sentencia;
  RAISE EXCEPTION 'no falló';
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE <> esperado THEN
    RAISE EXCEPTION '%: se esperaba % y llegó % (%)', caso, esperado, SQLSTATE, SQLERRM;
  END IF;
END
$$;

INSERT INTO sync.esquema_evento (event_type, schema_version, esquema, productor) VALUES
  ('prueba72.cita.creada', 1, '{"type": "object"}', 'PSI'),
  ('prueba72.cita.creada', 2, '{"type": "object", "properties": {"modalidad": {"type": "string"}}}', 'PSI');
INSERT INTO sync.suscripcion_evento (event_type, consumidor, proceso) VALUES ('prueba72.cita.creada', 'prueba-agenda', 'worker');

DO $$
BEGIN
  IF (SELECT publico FROM sync.esquema_evento WHERE event_type = 'prueba72.cita.creada' AND schema_version = 1) THEN
    RAISE EXCEPTION 'publico debía nacer en falso';
  END IF;

  -- Una versión registrada no cambia ni se borra (23001: restrict_violation).
  PERFORM sync_esquemas_test.debe_fallar(
    $q$UPDATE sync.esquema_evento SET esquema = '{}' WHERE event_type = 'prueba72.cita.creada' AND schema_version = 1$q$,
    '23001', 'UPDATE del esquema');
  PERFORM sync_esquemas_test.debe_fallar(
    $q$UPDATE sync.esquema_evento SET publico = true WHERE event_type = 'prueba72.cita.creada' AND schema_version = 2$q$,
    '23001', 'UPDATE de publico');
  PERFORM sync_esquemas_test.debe_fallar(
    $q$DELETE FROM sync.esquema_evento WHERE event_type = 'prueba72.cita.creada' AND schema_version = 2$q$,
    '23001', 'DELETE de una versión');
  IF (SELECT count(*) FROM sync.esquema_evento WHERE event_type = 'prueba72.cita.creada') <> 2 THEN
    RAISE EXCEPTION 'las dos versiones debían seguir registradas';
  END IF;

  -- La PK rechaza una versión repetida; la versión empieza en 1.
  PERFORM sync_esquemas_test.debe_fallar(
    $q$INSERT INTO sync.esquema_evento (event_type, schema_version, esquema, productor) VALUES ('prueba72.cita.creada', 2, '{}', 'PSI')$q$,
    '23505', 'versión repetida');
  PERFORM sync_esquemas_test.debe_fallar(
    $q$INSERT INTO sync.esquema_evento (event_type, schema_version, esquema, productor) VALUES ('prueba72.cita.cancelada', 0, '{}', 'PSI')$q$,
    '23514', 'versión 0');

  -- Suscripciones: una fila por tipo y consumidor, con el formato de consumidor del relay y proceso api o worker.
  PERFORM sync_esquemas_test.debe_fallar(
    $q$INSERT INTO sync.suscripcion_evento (event_type, consumidor, proceso) VALUES ('prueba72.cita.creada', 'prueba-agenda', 'api')$q$,
    '23505', 'suscripción repetida');
  PERFORM sync_esquemas_test.debe_fallar(
    $q$INSERT INTO sync.suscripcion_evento (event_type, consumidor, proceso) VALUES ('prueba72.cita.creada', 'Prueba_Agenda', 'worker')$q$,
    '23514', 'consumidor con formato inválido');
  PERFORM sync_esquemas_test.debe_fallar(
    $q$INSERT INTO sync.suscripcion_evento (event_type, consumidor, proceso) VALUES ('prueba72.cita.creada', 'prueba-otro', 'relay')$q$,
    '23514', 'proceso desconocido');

  -- Las suscripciones sí se reemplazan: el proceso borra las que ya no declara.
  DELETE FROM sync.suscripcion_evento WHERE consumidor = 'prueba-agenda';
  IF EXISTS (SELECT 1 FROM sync.suscripcion_evento WHERE consumidor = 'prueba-agenda') THEN
    RAISE EXCEPTION 'la suscripción debía borrarse';
  END IF;
END $$;

-- Regla 8: anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      IF has_table_privilege(rol, 'sync.esquema_evento', 'SELECT') OR has_table_privilege(rol, 'sync.suscripcion_evento', 'SELECT')
         OR has_table_privilege(rol, 'sync.esquema_evento', 'INSERT') OR has_table_privilege(rol, 'sync.suscripcion_evento', 'INSERT') THEN
        RAISE EXCEPTION '% no debía acceder al registro de esquemas ni a las suscripciones', rol;
      END IF;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
