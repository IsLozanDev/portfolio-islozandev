-- Prueba de 02g_not_aviso_envio_por_vencer (spec 56). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Solo lectura de la semilla, como superusuario; todo en una transacción que se revierte.

BEGIN;

-- Plantilla base CPE_ENVIO_POR_VENCER: sin tenant, versión 1, activa, personalizable, con sus seis variables y un
-- ejemplo por variable; ninguna del adquirente (TR-RNF-026).
DO $$ BEGIN
  IF (SELECT count(*) FROM ntf.plantilla
       WHERE tenant_id IS NULL AND codigo = 'CPE_ENVIO_POR_VENCER' AND version = 1 AND activa AND personalizable
         AND idioma = 'es' AND canal = 'CORREO' AND creado_por IS NULL) <> 1 THEN
    RAISE EXCEPTION 'debía existir la plantilla base CPE_ENVIO_POR_VENCER';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable
       WHERE id = '56000000-0000-0000-0000-000000000001')
     <> '["fecha_emision","intentos","serie_numero","tenant","tipo","vence_envio_en"]'::jsonb THEN
    RAISE EXCEPTION 'CPE_ENVIO_POR_VENCER debía declarar sus seis variables';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE id = '56000000-0000-0000-0000-000000000001' AND NOT variable ? 'ejemplo') THEN
    RAISE EXCEPTION 'cada variable de CPE_ENVIO_POR_VENCER debía declarar su ejemplo';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla
              WHERE id = '56000000-0000-0000-0000-000000000001' AND (cuerpo ILIKE '%adquirente%' OR asunto ILIKE '%adquirente%')) THEN
    RAISE EXCEPTION 'CPE_ENVIO_POR_VENCER no debía usar datos del adquirente';
  END IF;
END $$;

ROLLBACK;
