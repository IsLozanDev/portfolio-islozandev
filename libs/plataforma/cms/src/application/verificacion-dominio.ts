import type { Dominio, RegistroDns } from '../domain/dominio.js';
import type { DependenciasCms } from './dependencias-cms.js';
import type { ResolutorDns } from './ports/resolutor-dns.js';

type DependenciasVerificacion = Pick<DependenciasCms, 'resolutorDns' | 'proveedorDominios'>;

/**
 * Un intento sobre un dominio propio, del worker o de «Verificar de nuevo»: deja `ultima_verificacion_en`; con los
 * registros DNS presentes pasa a `VERIFICADO`, y con el TLS emitido a `ACTIVO` (TR-RN-042). A las 72 h sin
 * registros pasa a `ERROR`.
 */
export async function avanzarVerificacion(dependencias: DependenciasVerificacion, dominio: Dominio, ahora: Date): Promise<void> {
  dominio.registrarIntento(ahora);
  if (dominio.estado === 'PENDIENTE_DNS') {
    if (await registrosPresentes(dependencias.resolutorDns, dominio.registrosDns)) dominio.marcarVerificado(ahora);
    else dominio.vencerSiCorresponde(ahora);
  }
  if (dominio.estado !== 'VERIFICADO') return;
  const { tlsEmitido } = await dependencias.proveedorDominios.estado(dominio.host);
  if (tlsEmitido) dominio.activar(ahora);
}

async function registrosPresentes(resolutor: ResolutorDns, registros: readonly RegistroDns[]): Promise<boolean> {
  for (const registro of registros) {
    if (!(await registroPresente(resolutor, registro))) return false;
  }
  return true;
}

async function registroPresente(resolutor: ResolutorDns, registro: RegistroDns): Promise<boolean> {
  const encontrados = registro.tipo === 'CNAME' ? await resolutor.cname(registro.nombre) : await resolutor.txt(registro.nombre);
  const esperado = normalizar(registro.valor);
  return encontrados.some((valor) => normalizar(valor) === esperado);
}

/** El DNS no distingue mayúsculas y un nombre puede llegar con el punto final. */
function normalizar(valor: string): string {
  return valor.trim().toLowerCase().replace(/\.$/, '');
}
