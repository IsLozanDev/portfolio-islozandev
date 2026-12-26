import type { CanalArco, DecisionArco, DerechoArco, TipoDocumentoTitular } from './derechos-arco';
import type { EstadoAporte, EstadoArco, ResultadoCancelacion } from './estados-arco';

/** Lo que devuelve `POST /v1/aud/arco` (spec 64). */
export interface SolicitudArcoRegistradaDto {
  id: string;
  numero: string;
  derecho: DerechoArco;
  canal: CanalArco;
  estado: EstadoArco;
  recibida_en: string;
  plazo_dias_habiles: number;
  vence_en: string;
  alerta_50_en: string;
  alerta_80_en: string;
  creado_en: string;
}

export interface TitularListadoDto {
  tipo_documento: TipoDocumentoTitular;
  numero_documento: string;
  nombre: string;
}

export interface TitularDto extends TitularListadoDto {
  correo: string | null;
}

/** Fila de `GET /v1/aud/arco` (specs 64 y 67). */
export interface SolicitudArcoListadaDto extends SolicitudArcoRegistradaDto {
  dias_habiles_restantes: number | null;
  vencida: boolean;
  prorrogada: boolean;
  respondida_en: string | null;
  titular: TitularListadoDto;
}

export interface ListadoSolicitudesArcoDto {
  items: SolicitudArcoListadaDto[];
  total: number;
}

export interface AlertaArcoDto {
  umbral: number;
  emitida_en: string;
}

export interface AporteArcoDto {
  aportante: string;
  estado: EstadoAporte;
  aportado_en: string | null;
  intentos: number;
  datos: Record<string, unknown> | null;
}

/** Lo que hizo un sistema con los datos del titular en una cancelación (spec 68). `detalle` trae solo conteos. */
export interface EjecucionCancelacionArcoDto {
  ejecutor: string;
  resultado: ResultadoCancelacion;
  detalle: Record<string, number> | null;
  ejecutado_en: string | null;
  intentos: number;
}

/** `GET /v1/aud/arco/:id` y la respuesta de cada paso de la atención (specs 64, 65, 67 y 68). */
export interface SolicitudArcoDetalleDto extends Omit<SolicitudArcoListadaDto, 'titular'> {
  descripcion: string;
  titular: TitularDto;
  persona_titular_id: string | null;
  documento_archivo_id: string;
  registrada_por: string | null;
  alertas: AlertaArcoDto[];
  atencion_iniciada_en: string | null;
  decision: DecisionArco | null;
  fundamento: string | null;
  decidida_en: string | null;
  decidida_por: string | null;
  ejecutada_en: string | null;
  prorroga_justificacion: string | null;
  prorrogada_en: string | null;
  vence_original_en: string | null;
  compilado_archivo_id: string | null;
  aportes: AporteArcoDto[];
  /** Solo la trae la API desde el spec 68. */
  cancelacion?: EjecucionCancelacionArcoDto[];
  version: number;
}

export interface Titular {
  tipoDocumento: TipoDocumentoTitular;
  numeroDocumento: string;
  nombre: string;
}

export interface TitularConCorreo extends Titular {
  correo: string | null;
}

/** Fechas de día (`recibidaEn`, `venceEn`, `respondidaEn`) como `YYYY-MM-DD`; instantes como `Date`. */
export interface SolicitudArcoRegistrada {
  id: string;
  numero: string;
  derecho: DerechoArco;
  canal: CanalArco;
  estado: EstadoArco;
  recibidaEn: string;
  plazoDiasHabiles: number;
  venceEn: string;
}

export interface SolicitudArcoListada extends SolicitudArcoRegistrada {
  diasHabilesRestantes: number | null;
  vencida: boolean;
  prorrogada: boolean;
  respondidaEn: string | null;
  titular: Titular;
}

export interface PaginaSolicitudesArco {
  items: SolicitudArcoListada[];
  total: number;
}

export interface AlertaArco {
  umbral: number;
  emitidaEn: Date;
}

export interface AporteArco {
  aportante: string;
  estado: EstadoAporte;
  aportadoEn: Date | null;
  intentos: number;
  datos: Record<string, unknown> | null;
}

export interface EjecucionCancelacionArco {
  ejecutor: string;
  resultado: ResultadoCancelacion;
  detalle: Record<string, number> | null;
  ejecutadoEn: Date | null;
  intentos: number;
}

export interface SolicitudArcoDetalle extends Omit<SolicitudArcoListada, 'titular'> {
  descripcion: string;
  titular: TitularConCorreo;
  personaTitularId: string | null;
  documentoArchivoId: string;
  alertas: AlertaArco[];
  atencionIniciadaEn: Date | null;
  decision: DecisionArco | null;
  fundamento: string | null;
  decididaEn: Date | null;
  ejecutadaEn: Date | null;
  prorrogaJustificacion: string | null;
  prorrogadaEn: Date | null;
  venceOriginalEn: string | null;
  compiladoArchivoId: string | null;
  aportes: AporteArco[];
  cancelacion: EjecucionCancelacionArco[];
  version: number;
}

/** Filtro de la bandeja; sin estado, `soloAbiertas` pide las abiertas por vencimiento. */
export interface FiltroSolicitudesArco {
  estado?: EstadoArco;
  derecho?: DerechoArco;
  soloAbiertas: boolean;
  soloVencidas: boolean;
  pagina: number;
  tamano: number;
}

export interface DatosRegistroArco {
  id: string;
  derecho: DerechoArco;
  canal: CanalArco;
  recibidaEn: string;
  descripcion: string;
  titular: TitularConCorreo;
  documentoArchivoId: string;
}

export interface DatosDecisionArco {
  decision: DecisionArco;
  fundamento: string;
  version: number;
}

const instante = (texto: string | null): Date | null => (texto ? new Date(texto) : null);

export function aSolicitudArcoRegistrada(dto: SolicitudArcoRegistradaDto): SolicitudArcoRegistrada {
  return {
    id: dto.id,
    numero: dto.numero,
    derecho: dto.derecho,
    canal: dto.canal,
    estado: dto.estado,
    recibidaEn: dto.recibida_en,
    plazoDiasHabiles: dto.plazo_dias_habiles,
    venceEn: dto.vence_en,
  };
}

function aTitular(dto: TitularListadoDto): Titular {
  return { tipoDocumento: dto.tipo_documento, numeroDocumento: dto.numero_documento, nombre: dto.nombre };
}

function aPlazoDeSolicitud(dto: Omit<SolicitudArcoListadaDto, 'titular'>): Omit<SolicitudArcoListada, 'titular'> {
  return {
    ...aSolicitudArcoRegistrada(dto),
    diasHabilesRestantes: dto.dias_habiles_restantes,
    vencida: dto.vencida,
    prorrogada: dto.prorrogada,
    respondidaEn: dto.respondida_en,
  };
}

export function aSolicitudArcoListada(dto: SolicitudArcoListadaDto): SolicitudArcoListada {
  return { ...aPlazoDeSolicitud(dto), titular: aTitular(dto.titular) };
}

function aAporteArco(dto: AporteArcoDto): AporteArco {
  return { aportante: dto.aportante, estado: dto.estado, aportadoEn: instante(dto.aportado_en), intentos: dto.intentos, datos: dto.datos };
}

function aEjecucionCancelacion(dto: EjecucionCancelacionArcoDto): EjecucionCancelacionArco {
  return { ejecutor: dto.ejecutor, resultado: dto.resultado, detalle: dto.detalle, ejecutadoEn: instante(dto.ejecutado_en), intentos: dto.intentos };
}

export function aSolicitudArcoDetalle(dto: SolicitudArcoDetalleDto): SolicitudArcoDetalle {
  return {
    ...aPlazoDeSolicitud(dto),
    descripcion: dto.descripcion,
    titular: { ...aTitular(dto.titular), correo: dto.titular.correo },
    personaTitularId: dto.persona_titular_id,
    documentoArchivoId: dto.documento_archivo_id,
    alertas: dto.alertas.map((alerta) => ({ umbral: alerta.umbral, emitidaEn: new Date(alerta.emitida_en) })),
    atencionIniciadaEn: instante(dto.atencion_iniciada_en),
    decision: dto.decision,
    fundamento: dto.fundamento,
    decididaEn: instante(dto.decidida_en),
    ejecutadaEn: instante(dto.ejecutada_en),
    prorrogaJustificacion: dto.prorroga_justificacion,
    prorrogadaEn: instante(dto.prorrogada_en),
    venceOriginalEn: dto.vence_original_en,
    compiladoArchivoId: dto.compilado_archivo_id,
    aportes: dto.aportes.map(aAporteArco),
    cancelacion: (dto.cancelacion ?? []).map(aEjecucionCancelacion),
    version: dto.version,
  };
}

/** El correo vacío viaja como null: la API lo exige solo en canal CORREO. */
export function cuerpoRegistro(datos: DatosRegistroArco): Record<string, unknown> {
  return {
    id: datos.id,
    derecho: datos.derecho,
    canal: datos.canal,
    recibida_en: datos.recibidaEn,
    descripcion: datos.descripcion.trim(),
    titular: {
      tipo_documento: datos.titular.tipoDocumento,
      numero_documento: datos.titular.numeroDocumento.trim(),
      nombre: datos.titular.nombre.trim(),
      correo: datos.titular.correo?.trim() || null,
    },
    documento_archivo_id: datos.documentoArchivoId,
  };
}

/** La categoría y la entidad con que ARC guarda el documento de identidad (spec 64): el autorizador las reconoce. */
export const CATEGORIA_DOCUMENTO_IDENTIDAD = 'DOCUMENTO_IDENTIDAD';
export const ENTIDAD_SOLICITUD_ARCO = 'aud.solicitud_arco';
