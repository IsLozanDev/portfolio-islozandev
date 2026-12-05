-- 02k · Notificaciones TR-NOT: plantillas base FE_RESUMEN_RECHAZADO y FE_BAJA_RECHAZADA (spec 55, TR-CA-147).
-- PostgreSQL 16. Reversible: rollback/02k_not_aviso_resumen_baja.sql.
-- Solo semilla, como 02g: el correo a los propietarios cuando SUNAT rechaza un resumen diario o una baja. Cada tenant
-- las personaliza con la API del spec 43; las variables son las finales. Ninguna lleva datos del adquirente (TR-RNF-026).

-- Sin FORCE para que el dueño escriba las filas base (la política de escritura solo deja filas del tenant); se repone enseguida.
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables)
VALUES (
  '55000000-0000-0000-0000-000000000001', NULL, 'FE_RESUMEN_RECHAZADO', 'Aviso de resumen diario rechazado por SUNAT', 'CORREO', 'es', 1,
  '{{tenant}}: SUNAT rechazó el resumen diario {{identificador}}',
  '<p>Hola:</p><p>SUNAT rechazó el resumen diario <strong>{{identificador}}</strong> de <strong>{{tenant}}</strong>, con {{comprobantes}} comprobantes emitidos el {{fecha_emision}}.</p><p>Respuesta de SUNAT: {{codigo}} - {{descripcion}}.</p><p>Las boletas siguen pendientes de envío y no entran solas a otro resumen. Revisa el comprobante observado y reenvía el resumen desde el monitor de facturación.</p>',
  '[{"nombre":"tenant","tipo":"texto","ejemplo":"Restaurante El Buen Sabor"},
    {"nombre":"identificador","tipo":"texto","ejemplo":"RC-20261209-1"},
    {"nombre":"fecha_emision","tipo":"fecha","ejemplo":"09/12/2026"},
    {"nombre":"comprobantes","tipo":"numero","ejemplo":"320"},
    {"nombre":"codigo","tipo":"texto","ejemplo":"2072"},
    {"nombre":"descripcion","tipo":"texto","ejemplo":"El total de la boleta no puede ser negativo"}]'
), (
  '55000000-0000-0000-0000-000000000002', NULL, 'FE_BAJA_RECHAZADA', 'Aviso de baja de comprobante rechazada por SUNAT', 'CORREO', 'es', 1,
  '{{tenant}}: SUNAT rechazó la baja de {{tipo}} {{serie_numero}}',
  '<p>Hola:</p><p>SUNAT rechazó la baja de la {{tipo}} <strong>{{serie_numero}}</strong> de <strong>{{tenant}}</strong>, informada en {{identificador}}.</p><p>Respuesta de SUNAT: {{codigo}} - {{descripcion}}.</p><p>El comprobante sigue aceptado. Si el plazo de la baja venció, emite una nota de crédito tipo 01.</p>',
  '[{"nombre":"tenant","tipo":"texto","ejemplo":"Restaurante El Buen Sabor"},
    {"nombre":"tipo","tipo":"texto","ejemplo":"Factura electrónica"},
    {"nombre":"serie_numero","tipo":"texto","ejemplo":"F001-00000102"},
    {"nombre":"identificador","tipo":"texto","ejemplo":"RA-20261209-1"},
    {"nombre":"codigo","tipo":"texto","ejemplo":"2324"},
    {"nombre":"descripcion","tipo":"texto","ejemplo":"El comprobante no puede darse de baja"}]'
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
