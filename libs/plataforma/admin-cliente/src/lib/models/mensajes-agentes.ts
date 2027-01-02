import type { EstadoAgente } from './agente';

/** Textos de los agentes locales en admin (TR-RF-134, spec 132), en español de Perú. */
export const ETIQUETAS_ESTADO_AGENTE: Readonly<Record<EstadoAgente, string>> = {
  EN_LINEA: 'En línea',
  FUERA_DE_LINEA: 'Fuera de línea',
  REVOCADO: 'Revocado',
  SIN_DATOS: 'Sin datos',
};

export const COLUMNAS_AGENTES = {
  equipo: 'Equipo',
  estado: 'Estado',
  sistema: 'Sistema',
  version: 'Versión',
  ultimaConexion: 'Última conexión',
} as const;

export const MENSAJES_AGENTES = {
  titulo: 'Agentes locales',
  subtitulo: (sucursal: string) => `Equipos de ${sucursal} conectados con la nube. Para ver los de otro local, cambia de sucursal arriba.`,
  sinAgentes: 'Aún no hay equipos enrolados',
  textoSinAgentes: 'Genera un código y úsalo al instalar el agente en el equipo del local.',
  generarCodigo: 'Generar código',
  nuncaConectado: 'Nunca',
  revocar: 'Revocar',
  tituloRevocar: (equipo: string) => `¿Revocar ${equipo}?`,
  textoRevocar: 'El equipo se desconecta y deja de funcionar. Para volver a usarlo hay que enrolarlo con un código nuevo.',
  revocado: (equipo: string) => `${equipo} quedó revocado`,
  tituloAnular: 'Hay un código sin usar',
  textoAnular: 'Si generas otro, el anterior queda anulado.',
  confirmarAnular: 'Generar otro',
} as const;

export const MENSAJES_CODIGO_ACTIVACION = {
  titulo: 'Código de activación',
  cerrar: 'Cerrar',
  generando: 'Generando código…',
  copiar: 'Copiar',
  copiado: 'Código copiado',
  noCopiado: 'No se pudo copiar. Escríbelo a mano.',
  para: (sucursal: string) => `Sirve una vez, para un equipo de ${sucursal}. No se vuelve a mostrar.`,
  venceEn: (tiempo: string) => `Vence en ${tiempo}`,
  vencido: 'El código venció sin usarse',
  generarOtro: 'Generar otro código',
  pasos: 'En el equipo del local',
  listaPasos: [
    'Descomprime el paquete «vitrina-edge».',
    'Abre PowerShell como administrador en esa carpeta.',
    'Ejecuta instalar.ps1 y escribe la dirección de la API y este código cuando los pida.',
  ],
  enrolado: (equipo: string) => `${equipo} quedó enrolado`,
  textoEnrolado: 'En unos segundos aparecerá en línea.',
} as const;
