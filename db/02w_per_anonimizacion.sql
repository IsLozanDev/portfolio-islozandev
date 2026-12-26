-- 02w · Personas TR-PER: anonimización de la persona por una cancelación ARCO (spec 68, TR-RF-090, TR-RN-030).
-- PostgreSQL 16. Reversible: rollback/02w_per_anonimizacion.sql.
-- La persona no se borra: conserva su id, roles y referencias, y sus datos pasan a valores de reemplazo. Los
-- consentimientos vigentes se revocan con el canal ARCO, que deja como evidencia por qué se revocaron.

-- ---------------------------------------------------------------------
-- 1. Persona: cuándo se anonimizó. Una persona anonimizada queda inactiva y sale de búsquedas y duplicados. El
--    documento de reemplazo se deriva del id: conserva uq_persona_documento y no se puede revertir.
-- ---------------------------------------------------------------------
ALTER TABLE per.persona
  ADD COLUMN anonimizada_en timestamptz NULL,
  ADD CONSTRAINT ck_persona_anonimizada_inactiva CHECK (anonimizada_en IS NULL OR NOT activo);

-- ---------------------------------------------------------------------
-- 2. Canal ARCO solo en la revocación: un titular no otorga consentimientos por una solicitud ARCO.
-- ---------------------------------------------------------------------
ALTER TABLE per.consentimiento
  DROP CONSTRAINT consentimiento_canal_revocacion_check,
  ADD CONSTRAINT ck_consentimiento_canal_revocacion CHECK (canal_revocacion IN ('PRESENCIAL', 'WEB', 'WHATSAPP', 'KIOSCO', 'ARCO'));
