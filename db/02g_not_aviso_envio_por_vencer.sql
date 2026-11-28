-- 02g · Notificaciones TR-NOT: plantilla base CPE_ENVIO_POR_VENCER (spec 56). PostgreSQL 16.
-- Reversible: rollback/02g_not_aviso_envio_por_vencer.sql.
-- Solo semilla, como 01s y 02d: el correo a los propietarios cuando un comprobante sigue sin enviarse a SUNAT a 24 h
-- del plazo (TR-CA-154). Cada tenant la personaliza con la API del spec 43; las variables son las finales (cambiarlas
-- rompe personalizaciones). Ninguna lleva datos del adquirente (TR-RNF-026).

-- Sin FORCE para que el dueño escriba la fila base (la política de escritura solo deja filas del tenant); se repone enseguida.
ALTER TABLE ntf.plantilla NO FORCE ROW LEVEL SECURITY;

INSERT INTO ntf.plantilla (id, tenant_id, codigo, nombre, canal, idioma, version, asunto, cuerpo, variables)
VALUES (
  '56000000-0000-0000-0000-000000000001', NULL, 'CPE_ENVIO_POR_VENCER', 'Aviso de comprobante por vencer su envío a SUNAT', 'CORREO', 'es', 1,
  '{{tenant}}: {{tipo}} {{serie_numero}} sin enviar a SUNAT',
  '<p>Hola:</p><p>La {{tipo}} <strong>{{serie_numero}}</strong> de <strong>{{tenant}}</strong>, emitida el {{fecha_emision}}, todavía no fue aceptada por SUNAT después de {{intentos}} reintentos.</p><p>El plazo de envío vence el {{vence_envio_en}}. Revisa la configuración del emisor electrónico o la conexión con SUNAT antes de esa fecha.</p>',
  '[{"nombre":"tenant","tipo":"texto","ejemplo":"Restaurante El Buen Sabor"},
    {"nombre":"tipo","tipo":"texto","ejemplo":"Factura electrónica"},
    {"nombre":"serie_numero","tipo":"texto","ejemplo":"F001-00000100"},
    {"nombre":"fecha_emision","tipo":"fecha","ejemplo":"25/11/2026"},
    {"nombre":"vence_envio_en","tipo":"texto","ejemplo":"28/11/2026 23:59"},
    {"nombre":"intentos","tipo":"numero","ejemplo":"12"}]'
);

ALTER TABLE ntf.plantilla FORCE ROW LEVEL SECURITY;
