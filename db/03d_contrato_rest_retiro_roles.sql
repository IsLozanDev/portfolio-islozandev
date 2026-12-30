-- 03d · Contrato de SazónPOS: retiro de roles_usuario (spec SP-11). PostgreSQL 16.
-- Reversible: rollback/03d_contrato_rest_retiro_roles.sql.
-- El backend del restaurante lee los roles con accesos_usuario desde SP-09. Uno anterior deja de abrir sesiones: se
-- actualiza antes de aplicar esta migración. Guía: docs/ops/contrato-bd-producto.md.
DROP FUNCTION contrato_rest.roles_usuario(uuid);
