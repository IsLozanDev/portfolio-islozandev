import type { TonoEstado } from '@vitrina/shared/ui';
import { ETIQUETAS_ESTADO_INCIDENTE, ETIQUETAS_ORIGEN_INCIDENTE, TONOS_ESTADO_INCIDENTE, type EstadoIncidente } from '../models/estados-incidente';
import type { IncidenteDetalle, TenantAfectado } from '../models/incidente';
import {
  MENSAJES_DETALLE_INCIDENTE,
  SIN_DATO,
  textoConocidoEl,
  textoResumenAlertas,
  textoResumenTenants,
  textoResumenTitulares,
  textoUmbralAlerta,
} from '../models/mensajes-incidentes';
import { accionesDe, type AccionesIncidente } from './acciones-incidente';
import { formatearFechaHora } from './formato';
import type { SeccionIncidente } from './secciones-incidente';

const SEPARADOR_RESUMEN = ' · ';
const SEPARADOR_LISTA = ', ';
const LARGO_MAXIMO_RESUMEN = 80;
const PUNTOS_SUSPENSIVOS = '…';

export interface TenantVista {
  id: string;
  razonSocial: string;
  ruc: string;
}

export interface AlertaVista {
  umbral: string;
  emitidaEn: string;
}

/** Todo lo que pinta el detalle, ya como texto. */
export interface VistaIncidente {
  codigo: string;
  estadoIncidente: EstadoIncidente;
  venceEn: Date | null;
  estado: string;
  tonoEstado: TonoEstado;
  origen: string;
  avisoIntegridad: boolean;
  datos: { fechaConocimiento: string; venceEn: string; descripcion: string; categorias: string; titulares: string; motivoDescarte: string | null };
  tenants: TenantVista[];
  medidas: string;
  notificacion: { notificadoEn: string; justificacionTardia: string | null };
  alertas: AlertaVista[];
  resumenes: Readonly<Record<SeccionIncidente, string>>;
  acciones: AccionesIncidente;
}

export function vistaDe(incidente: IncidenteDetalle): VistaIncidente {
  const tenants = incidente.tenants.map(tenantVista);
  const alertas = incidente.alertas.map((alerta) => ({ umbral: textoUmbralAlerta(alerta.umbralHoras), emitidaEn: formatearFechaHora(alerta.emitidaEn) }));
  return {
    codigo: incidente.codigo,
    estadoIncidente: incidente.estado,
    venceEn: incidente.venceEn,
    estado: ETIQUETAS_ESTADO_INCIDENTE[incidente.estado],
    tonoEstado: TONOS_ESTADO_INCIDENTE[incidente.estado],
    origen: ETIQUETAS_ORIGEN_INCIDENTE[incidente.origen],
    avisoIntegridad: incidente.estado === 'BORRADOR' && incidente.origen === 'INTEGRIDAD',
    datos: {
      fechaConocimiento: formatearFechaHora(incidente.fechaConocimiento),
      venceEn: formatearFechaHora(incidente.venceEn),
      descripcion: incidente.descripcion,
      categorias: incidente.categoriasDatos.join(SEPARADOR_LISTA) || SIN_DATO,
      titulares: incidente.titularesEstimados === null ? SIN_DATO : String(incidente.titularesEstimados),
      motivoDescarte: incidente.motivoDescarte,
    },
    tenants,
    medidas: incidente.medidas ?? MENSAJES_DETALLE_INCIDENTE.sinMedidas,
    notificacion: { notificadoEn: textoNotificacion(incidente), justificacionTardia: incidente.justificacionTardia },
    alertas,
    resumenes: {
      datos: resumenDatos(incidente),
      tenants: textoResumenTenants(tenants.length, tenants.map((tenant) => tenant.razonSocial).join(SEPARADOR_LISTA)),
      medidas: recortar(incidente.medidas ?? MENSAJES_DETALLE_INCIDENTE.sinMedidas),
      notificacion: textoNotificacion(incidente),
      alertas: alertas.length ? textoResumenAlertas(alertas.map((alerta) => alerta.umbral).join(SEPARADOR_LISTA)) : MENSAJES_DETALLE_INCIDENTE.sinAlertas,
    },
    acciones: accionesDe(incidente.estado),
  };
}

function tenantVista(tenant: TenantAfectado): TenantVista {
  return { id: tenant.id, razonSocial: tenant.razonSocial ?? MENSAJES_DETALLE_INCIDENTE.tenantInexistente, ruc: tenant.ruc ?? SIN_DATO };
}

function textoNotificacion(incidente: IncidenteDetalle): string {
  if (incidente.notificadoAnpdEn) return formatearFechaHora(incidente.notificadoAnpdEn);
  return incidente.estado === 'DESCARTADO' ? MENSAJES_DETALLE_INCIDENTE.sinNotificar : MENSAJES_DETALLE_INCIDENTE.pendienteNotificar;
}

function resumenDatos(incidente: IncidenteDetalle): string {
  const partes = [incidente.fechaConocimiento ? textoConocidoEl(formatearFechaHora(incidente.fechaConocimiento)) : null];
  if (incidente.titularesEstimados !== null) partes.push(textoResumenTitulares(incidente.titularesEstimados));
  return partes.filter((parte) => parte !== null).join(SEPARADOR_RESUMEN) || recortar(incidente.descripcion);
}

function recortar(texto: string): string {
  return texto.length > LARGO_MAXIMO_RESUMEN ? texto.slice(0, LARGO_MAXIMO_RESUMEN).trimEnd() + PUNTOS_SUSPENSIVOS : texto;
}
