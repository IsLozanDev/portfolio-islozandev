import type { AporteArcoDto, EjecucionCancelacionArcoDto, SolicitudArcoDetalleDto, SolicitudArcoListadaDto } from '../lib/models/solicitud-arco';

export const ID_SOLICITUD = '0193f3a0-0000-4000-8000-00000000a001';
export const ID_DOCUMENTO = '0193f3a0-0000-4000-8000-00000000f001';
export const ID_PERSONA = '0193f3a0-0000-4000-8000-00000000b001';
export const ID_COMPILADO = '0193f3a0-0000-4000-8000-00000000c001';

/** Lo que entrega PER (spec 65): datos de la persona, contactos, direcciones y consentimientos. */
export const DATOS_APORTE_PER: Record<string, unknown> = {
  nombres: 'Juana',
  apellido_paterno: 'Quispe',
  fecha_nacimiento: '1990-05-14',
  roles: ['CLIENTE'],
  contactos: [
    { tipo: 'CORREO', valor: 'juana@correo.pe', principal: true },
    { tipo: 'TELEFONO', valor: '+51987654321', principal: false },
  ],
  direcciones: [],
  consentimientos: [{ finalidad: 'PUBLICIDAD', version_texto: 'v2', canal: 'WEB', otorgado_en: '2026-09-01T15:30:00Z' }],
};

/** Lo que entrega AUD (spec 65): los accesos sensibles a los datos del titular. */
export const DATOS_APORTE_AUD: Record<string, unknown> = {
  desde: '2025-10-12',
  hasta: '2026-10-12',
  accesos: [{ fecha: '2026-10-01T14:00:00Z', recurso_tipo: 'EXPEDIENTE', recurso_id: 'EXP-12', finalidad: 'ATENCION' }],
  truncado: false,
};

export function aporteDePrueba(cambios: Partial<AporteArcoDto> = {}): AporteArcoDto {
  return { aportante: 'PER', estado: 'APORTADO', aportado_en: '2026-10-13T15:00:00Z', intentos: 1, datos: DATOS_APORTE_PER, ...cambios };
}

export function filaDePrueba(cambios: Partial<SolicitudArcoListadaDto> = {}): SolicitudArcoListadaDto {
  return {
    id: ID_SOLICITUD,
    numero: 'ARCO-2026-00001',
    derecho: 'ACCESO',
    canal: 'CORREO',
    estado: 'REGISTRADA',
    recibida_en: '2026-10-12',
    plazo_dias_habiles: 20,
    vence_en: '2026-11-04',
    alerta_50_en: '2026-10-23',
    alerta_80_en: '2026-10-30',
    creado_en: '2026-10-12T15:00:00Z',
    dias_habiles_restantes: 20,
    vencida: false,
    prorrogada: false,
    respondida_en: null,
    titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe' },
    ...cambios,
  };
}

export function detalleDePrueba(cambios: Partial<SolicitudArcoDetalleDto> = {}): SolicitudArcoDetalleDto {
  const { titular, ...fila } = filaDePrueba();
  return {
    ...fila,
    descripcion: 'Quiero saber qué datos míos guardan',
    titular: { ...titular, correo: 'juana@correo.pe' },
    persona_titular_id: ID_PERSONA,
    documento_archivo_id: ID_DOCUMENTO,
    registrada_por: null,
    alertas: [],
    atencion_iniciada_en: null,
    decision: null,
    fundamento: null,
    decidida_en: null,
    decidida_por: null,
    ejecutada_en: null,
    prorroga_justificacion: null,
    prorrogada_en: null,
    vence_original_en: null,
    compilado_archivo_id: null,
    aportes: [],
    version: 1,
    ...cambios,
  };
}

export const CANCELACION_EJECUTADA_EN = '2026-10-20T15:00:00Z';

export function ejecucionDePrueba(cambios: Partial<EjecucionCancelacionArcoDto> = {}): EjecucionCancelacionArcoDto {
  return { ejecutor: 'PER', resultado: 'ANONIMIZADO', detalle: { contactos: 2, direcciones: 1 }, ejecutado_en: CANCELACION_EJECUTADA_EN, intentos: 1, ...cambios };
}

/** Los tres sistemas de plataforma tras una cancelación completa (spec 68). */
export const EJECUCIONES_COMPLETAS: EjecucionCancelacionArcoDto[] = [
  ejecucionDePrueba({ detalle: { contactos: 2, direcciones: 1, consentimientos_revocados: 3 } }),
  ejecucionDePrueba({ ejecutor: 'NOT', detalle: { mensajes: 4 } }),
  ejecucionDePrueba({ ejecutor: 'FE', resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes: 3 } }),
];

/** Una CANCELACION decidida PROCEDE en EN_EJECUCION, todavía sin ejecutar. */
export function cancelacionDePrueba(cambios: Partial<SolicitudArcoDetalleDto> = {}): SolicitudArcoDetalleDto {
  return detalleDePrueba({
    numero: 'ARCO-2026-00007',
    derecho: 'CANCELACION',
    estado: 'EN_EJECUCION',
    decision: 'PROCEDE',
    fundamento: 'Se verificó la identidad del titular.',
    cancelacion: [],
    ...cambios,
  });
}

export const cancelacionCompletaDePrueba = (): SolicitudArcoDetalleDto =>
  cancelacionDePrueba({ cancelacion: EJECUCIONES_COMPLETAS, ejecutada_en: CANCELACION_EJECUTADA_EN, version: 2 });

export const cancelacionConErrorDePrueba = (): SolicitudArcoDetalleDto =>
  cancelacionDePrueba({
    cancelacion: [EJECUCIONES_COMPLETAS[0], ejecucionDePrueba({ ejecutor: 'NOT', resultado: 'ERROR', detalle: null, ejecutado_en: null, intentos: 2 }), EJECUCIONES_COMPLETAS[2]],
    version: 2,
  });
