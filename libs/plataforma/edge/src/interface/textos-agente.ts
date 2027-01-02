import { LONGITUDES_AGENTE_EDGE } from '@vitrina/shared/contracts';
import { z } from 'zod';

const SIN_CARACTERES_DE_CONTROL = /^\P{Cc}*$/u;
const texto = (longitudMaxima: number) => z.string().trim().min(1).max(longitudMaxima).regex(SIN_CARACTERES_DE_CONTROL);

/** Lo que el equipo declara de sí mismo, al canjear y al conectarse. */
export const EsquemaNombreEquipo = texto(LONGITUDES_AGENTE_EDGE.nombreEquipo);
export const EsquemaSistemaOperativo = texto(LONGITUDES_AGENTE_EDGE.sistemaOperativo);
export const EsquemaVersionAgente = texto(LONGITUDES_AGENTE_EDGE.versionAgente);
