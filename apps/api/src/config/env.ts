import { camposEntornoFe } from '@vitrina/plataforma/comprobantes';
import { camposEntornoEventos } from '@vitrina/plataforma/eventos';
import { camposEntornoIdentidad, exigirProveedorReal } from '@vitrina/plataforma/identidad';
import { camposEntornoNotificaciones, exigirProveedorCorreoEnProduccion } from '@vitrina/plataforma/notificaciones';
import { camposEntornoObservabilidad, exigirSalFueraDeLocal } from '@vitrina/plataforma/observabilidad';
import { camposEntornoSecretos, exigirClaveMaestraEnProduccion } from '@vitrina/plataforma/secretos';
import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Caché de permisos efectivos (TR-RNF-101).
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  // Ingreso con contraseña y MFA por la API (spec 18b). Es pública: la misma que usa el navegador.
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  // TR-RN-009: antigüedad máxima del MFA para @RequiereMfa.
  SEG_MFA_MAX_EDAD_SEG: z.coerce.number().int().positive().default(900),
  // Admin API de Supabase (invitaciones, TR-RF-009). Solo apps/api (regla 9).
  SUPABASE_SECRET_KEY: z.string().min(1),
  // Página de aceptación de invitaciones (spec 14); recibe ?token=.
  SEG_URL_INVITACION: z.url({ protocol: /^https?$/ }),
  SEG_INVITACION_HORAS: z.coerce.number().int().positive().default(72),
  // Reproceso de fallidos (spec 11): la misma política de reintentos que el worker.
  EVT_INTENTOS: z.coerce.number().int().positive().default(8),
  EVT_BACKOFF_MS: z.coerce.number().int().positive().default(5000),
  EVT_BACKOFF_MAX_MS: z.coerce.number().int().positive().default(600_000),
  // Spec 72: EVT_ESQUEMAS_ARRANQUE (estricto por defecto; aviso solo registra el error).
  ...camposEntornoEventos,
  // Código del tenant operador: el único que da de alta tenants (spec 12).
  ORG_TENANT_OPERADOR: z.string().min(3).max(30).default('plataforma'),
  // Bucket privado de Supabase Storage para TR-ARC (spec 33); lo crea supabase/migrations.
  ARC_BUCKET: z.string().min(1).default('archivos'),
  // Orígenes del navegador con CORS (U-06); ver cors.ts. Sin valor, CORS apagado.
  ORIGENES_PERMITIDOS: z.string().optional(),
  // Spec 21: logs, sal de documentos y ambiente (TR-RNF-026, TR-RNF-111).
  ...camposEntornoObservabilidad,
  // Spec 28: proveedor de identidad; el falso no se admite en producción.
  ...camposEntornoIdentidad,
  // Spec 41: claves maestras de la bóveda (SEC_CLAVES_MAESTRAS, SEC_CLAVE_ACTIVA); obligatorias en producción.
  ...camposEntornoSecretos,
  // Spec 42: Resend (RESEND_API_KEY, RESEND_WEBHOOK_SECRET), remitente y sal del destino; obligatorias en producción.
  ...camposEntornoNotificaciones,
  // Spec 50: FE_PRODUCCION_PERMITIDA y FE_SIMULADO_PERMITIDO (por defecto false; ver docs/ops/supabase-ambientes.md).
  ...camposEntornoFe,
  // Spec 84h: contacto del User-Agent de Nominatim (correo o URL). Sin él, «Ubicar en el mapa» responde 503 y la API arranca igual.
  GEOCODIFICACION_CONTACTO: z.string().trim().min(1).optional(),
})
  .superRefine(exigirSalFueraDeLocal)
  .superRefine(exigirProveedorReal)
  .superRefine(exigirClaveMaestraEnProduccion)
  .superRefine(exigirProveedorCorreoEnProduccion);

export type Config = z.infer<typeof esquema>;

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const resultado = esquema.safeParse(env);
  if (!resultado.success) {
    // Solo la ruta: el mensaje de zod puede arrastrar el valor, y DATABASE_URL lleva la clave.
    const detalle = resultado.error.issues.map((i) => `${i.path.join('.')}: ${i.code}`).join('; ');
    throw new Error(`Variables de entorno inválidas: ${detalle}`);
  }
  return resultado.data;
}
