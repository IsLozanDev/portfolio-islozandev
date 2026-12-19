import { camposEntornoAntivirus, exigirAntivirusReal } from '@vitrina/plataforma/archivos';
import { camposEntornoFe } from '@vitrina/plataforma/comprobantes';
import { camposEntornoEventos } from '@vitrina/plataforma/eventos';
import { camposEntornoNotificaciones, exigirProveedorCorreoEnProduccion } from '@vitrina/plataforma/notificaciones';
import { camposEntornoObservabilidad, exigirSalFueraDeLocal } from '@vitrina/plataforma/observabilidad';
import { camposEntornoSecretos, exigirClaveMaestraEnProduccion } from '@vitrina/plataforma/secretos';
import { z } from 'zod';

const entero = (defecto: number) => z.coerce.number().int().positive().default(defecto);

const cron = (defecto: string) => z.string().trim().regex(/^\S+( \S+){4}$/).default(defecto);

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  // Spec 33: el worker lee y borra objetos del bucket privado de TR-ARC. La secret key solo la reciben
  // apps/api y apps/worker (regla 9).
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_SECRET_KEY: z.string().min(1),
  ARC_BUCKET: z.string().min(1).default('archivos'),
  // Limpieza diaria de cargas que nunca se confirmaron, en America/Lima (cron de 5 campos).
  ARC_LIMPIEZA_CRON: cron('45 3 * * *'),
  // Spec 34: antivirus del análisis (ARC_ANTIVIRUS, CLAMAV_*) y barrido de análisis atascados, en America/Lima.
  ...camposEntornoAntivirus,
  ARC_REENCOLADO_CRON: cron('*/5 * * * *'),
  EVT_INTERVALO_MS: entero(1000),
  // TR-RN-035: el relay no lee filas más nuevas que el margen.
  EVT_MARGEN_SEG: z.coerce.number().int().nonnegative().default(2),
  EVT_LOTE: entero(500),
  EVT_REBARRIDO_SEG: entero(60),
  EVT_VENTANA_SEG: entero(300),
  // RF-095: intentos por entrega antes de la cola de fallidos.
  EVT_INTENTOS: entero(8),
  EVT_BACKOFF_MS: entero(5000),
  EVT_BACKOFF_MAX_MS: entero(600_000),
  EVT_CONCURRENCIA: entero(5),
  // Spec 72: EVT_ESQUEMAS_ARRANQUE (estricto por defecto; aviso solo registra el error).
  ...camposEntornoEventos,
  // Spec 18: cada cuánto se vencen los accesos de soporte (el corte real es membresia.hasta, al instante).
  SOPORTE_VENCIMIENTO_CADA_MS: entero(60_000),
  // Spec 83: cada cuánto se verifican por DNS los dominios propios pendientes (10 min).
  CMS_VERIFICACION_CADA_MS: entero(600_000),
  // Spec 20b: verificación diaria de la cadena de auditoría, en America/Lima (cron de 5 campos).
  AUD_VERIFICACION_CRON: cron('30 3 * * *'),
  // Spec 63: cada cuánto se revisan los plazos de 48 h de los incidentes (15 min: el umbral de 40 h pide minutos).
  AUD_PLAZOS_INCIDENTES_CADA_MS: entero(900_000),
  // Spec 64: alertas al 50 % y 80 % del plazo de las solicitudes ARCO, una vez al día en America/Lima.
  AUD_PLAZOS_ARCO_CRON: cron('0 7 * * *'),
  // Spec 63: código del tenant operador, donde viven los incidentes (el mismo que la api).
  ORG_TENANT_OPERADOR: z.string().min(3).max(30).default('plataforma'),
  // Spec 21: logs, sal de documentos y ambiente (TR-RNF-026, TR-RNF-111).
  ...camposEntornoObservabilidad,
  // Spec 41: claves maestras de la bóveda, las mismas que la api; obligatorias en producción.
  ...camposEntornoSecretos,
  // Spec 42: Resend (RESEND_API_KEY, RESEND_WEBHOOK_SECRET), remitente y sal del destino; obligatorias en producción.
  ...camposEntornoNotificaciones,
  // Spec 56: cada cuánto se barre el calendario de reintentos de envío a SUNAT.
  FE_REINTENTOS_CADA_MS: entero(60_000),
  // Spec 55: cada cuánto se barren el resumen diario de boletas y las comunicaciones de baja (15 min).
  FE_RESUMEN_CADA_MS: entero(900_000),
  // Spec 50: FE_PRODUCCION_PERMITIDA y FE_SIMULADO_PERMITIDO (por defecto false; ver docs/ops/supabase-ambientes.md).
  ...camposEntornoFe,
})
  .superRefine(exigirSalFueraDeLocal)
  .superRefine(exigirAntivirusReal)
  .superRefine(exigirClaveMaestraEnProduccion)
  .superRefine(exigirProveedorCorreoEnProduccion);

export type Config = z.infer<typeof esquema>;

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const resultado = esquema.safeParse(env);
  if (!resultado.success) {
    // Solo la ruta: el mensaje de zod puede arrastrar el valor, y DATABASE_URL lleva la clave.
    const detalle = resultado.error.issues.map((problema) => `${problema.path.join('.')}: ${problema.code}`).join('; ');
    throw new Error(`Variables de entorno inválidas: ${detalle}`);
  }
  return resultado.data;
}
