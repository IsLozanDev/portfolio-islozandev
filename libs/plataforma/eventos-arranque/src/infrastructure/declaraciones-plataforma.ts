import { DECLARACIONES_ARC } from '@vitrina/plataforma/archivos';
import { DECLARACIONES_AUD } from '@vitrina/plataforma/auditoria';
import { DECLARACIONES_CAT } from '@vitrina/plataforma/catalogos';
import { DECLARACIONES_CMS } from '@vitrina/plataforma/cms';
import { DECLARACIONES_FE } from '@vitrina/plataforma/comprobantes';
import { DECLARACIONES_SEQ } from '@vitrina/plataforma/correlativos';
import { DECLARACIONES_EDGE } from '@vitrina/plataforma/edge';
import { DECLARACIONES_IDN } from '@vitrina/plataforma/identidad';
import { registrarDeclaraciones, type DeclaracionEvento, type RegistroDeEsquemas } from '@vitrina/plataforma/kernel';
import { DECLARACIONES_NOT } from '@vitrina/plataforma/notificaciones';
import { DECLARACIONES_ORG } from '@vitrina/plataforma/org';
import { DECLARACIONES_CFG } from '@vitrina/plataforma/parametros';
import { DECLARACIONES_PER } from '@vitrina/plataforma/personas';
import { DECLARACIONES_SEG } from '@vitrina/plataforma/seguridad';

/** Todos los eventos que publican las libs de plataforma. Una lib nueva con eventos se suma aquí y en ningún otro lado. */
export const DECLARACIONES_PLATAFORMA: readonly DeclaracionEvento[] = [
  ...DECLARACIONES_ORG,
  ...DECLARACIONES_SEG,
  ...DECLARACIONES_CFG,
  ...DECLARACIONES_SEQ,
  ...DECLARACIONES_CAT,
  ...DECLARACIONES_AUD,
  ...DECLARACIONES_IDN,
  ...DECLARACIONES_PER,
  ...DECLARACIONES_ARC,
  ...DECLARACIONES_NOT,
  ...DECLARACIONES_FE,
  ...DECLARACIONES_CMS,
  ...DECLARACIONES_EDGE,
];

/** El mismo registro para `api`, `worker` y sus CLI: ningún proceso publica con una lista propia (spec 72). */
export function registrarEsquemasPlataforma(validador: RegistroDeEsquemas): void {
  registrarDeclaraciones(validador, DECLARACIONES_PLATAFORMA);
}
