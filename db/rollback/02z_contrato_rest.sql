-- Deja la base como la dejó 02y_seg_menu_por_producto.sql: el esquema contrato_rest no existía. Los roles no se borran:
-- son del clúster, en CI los comparten las bases temporales y sazonpos_app puede tener LOGIN y contraseña.
-- sazonpos_app solo tenía privilegios en contrato_rest, así que se van con el esquema.
DROP SCHEMA contrato_rest CASCADE;

-- Revoca todo lo concedido a contrato_rest_dueno en esta base; sus funciones ya no existen.
DROP OWNED BY contrato_rest_dueno;
