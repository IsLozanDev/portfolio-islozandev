-- Deja per como lo dejó 01l_per_fusion: sin anonimización ni canal ARCO (spec 68). Se niega si hay personas
-- anonimizadas o consentimientos revocados por ARCO: son la evidencia de que se atendió la cancelación. Todo en un DO
-- para que el NO FORCE (el dueño ve las filas de todos los tenants) no quede si se corta.
DO $$
BEGIN
  ALTER TABLE per.persona NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE per.consentimiento NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM per.persona WHERE anonimizada_en IS NOT NULL)
     OR EXISTS (SELECT 1 FROM per.consentimiento WHERE canal_revocacion = 'ARCO') THEN
    RAISE EXCEPTION 'Hay personas anonimizadas o consentimientos revocados por ARCO: no se revierte 02w_per_anonimizacion con ellos'
      USING ERRCODE = 'object_in_use';
  END IF;
  ALTER TABLE per.consentimiento FORCE ROW LEVEL SECURITY;
  ALTER TABLE per.persona FORCE ROW LEVEL SECURITY;
END
$$;

ALTER TABLE per.consentimiento
  DROP CONSTRAINT ck_consentimiento_canal_revocacion,
  ADD CONSTRAINT consentimiento_canal_revocacion_check CHECK (canal_revocacion IN ('PRESENCIAL','WEB','WHATSAPP','KIOSCO'));

ALTER TABLE per.persona
  DROP CONSTRAINT ck_persona_anonimizada_inactiva,
  DROP COLUMN anonimizada_en;
