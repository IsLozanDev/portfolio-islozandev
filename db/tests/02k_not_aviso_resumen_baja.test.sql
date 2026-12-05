-- Prueba de 02k_not_aviso_resumen_baja (spec 55). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Solo lectura de la semilla, como superusuario; todo en una transacción que se revierte.

BEGIN;

-- Plantillas base FE_RESUMEN_RECHAZADO y FE_BAJA_RECHAZADA: sin tenant, versión 1, activas, personalizables, con sus
-- seis variables y un ejemplo por variable; ninguna del adquirente (TR-RNF-026).
DO $$ BEGIN
  IF (SELECT count(*) FROM ntf.plantilla
       WHERE tenant_id IS NULL AND codigo IN ('FE_RESUMEN_RECHAZADO', 'FE_BAJA_RECHAZADA') AND version = 1 AND activa AND personalizable
         AND idioma = 'es' AND canal = 'CORREO' AND creado_por IS NULL) <> 2 THEN
    RAISE EXCEPTION 'debían existir las plantillas base FE_RESUMEN_RECHAZADO y FE_BAJA_RECHAZADA';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable
       WHERE id = '55000000-0000-0000-0000-000000000001')
     <> '["codigo","comprobantes","descripcion","fecha_emision","identificador","tenant"]'::jsonb THEN
    RAISE EXCEPTION 'FE_RESUMEN_RECHAZADO debía declarar sus seis variables';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable
       WHERE id = '55000000-0000-0000-0000-000000000002')
     <> '["codigo","descripcion","identificador","serie_numero","tenant","tipo"]'::jsonb THEN
    RAISE EXCEPTION 'FE_BAJA_RECHAZADA debía declarar sus seis variables';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE codigo IN ('FE_RESUMEN_RECHAZADO', 'FE_BAJA_RECHAZADA') AND NOT variable ? 'ejemplo') THEN
    RAISE EXCEPTION 'cada variable debía declarar su ejemplo';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla
              WHERE codigo IN ('FE_RESUMEN_RECHAZADO', 'FE_BAJA_RECHAZADA') AND (cuerpo ILIKE '%adquirente%' OR asunto ILIKE '%adquirente%')) THEN
    RAISE EXCEPTION 'las plantillas no debían usar datos del adquirente';
  END IF;
END $$;

ROLLBACK;
