import { HttpException, HttpStatus } from '@nestjs/common';
import type { z } from 'zod';

const CODIGO_SOLICITUD_INVALIDA = 'SOLICITUD_INVALIDA';
const RUTA_DE_LA_ENTRADA = '(entrada)';

/** 400 con las rutas de los campos inválidos, nunca sus valores (mismo criterio que notificaciones). */
export function validar<Entrada>(esquema: z.ZodType<Entrada>, entrada: unknown): Entrada {
  const resultado = esquema.safeParse(entrada);
  if (resultado.success) return resultado.data;
  const campos = [...new Set(resultado.error.issues.map((problema) => problema.path.join('.') || RUTA_DE_LA_ENTRADA))];
  throw new HttpException({ codigo: CODIGO_SOLICITUD_INVALIDA, errores: campos }, HttpStatus.BAD_REQUEST);
}
