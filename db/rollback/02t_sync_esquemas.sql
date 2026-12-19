-- Deja sync sin el registro de esquemas ni las suscripciones (spec 72). Es un catálogo que el despliegue vuelve a
-- llenar con eventos:registrar y con el arranque del worker: se borra con sus filas.
DROP TABLE sync.suscripcion_evento;
DROP TABLE sync.esquema_evento;
DROP FUNCTION sync.proteger_esquema_evento();
