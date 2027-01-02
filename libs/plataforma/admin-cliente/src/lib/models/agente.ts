export type EstadoAgente = 'EN_LINEA' | 'FUERA_DE_LINEA' | 'REVOCADO' | 'SIN_DATOS';

export interface FilaAgenteRespuesta {
  id: string;
  nombre_equipo: string;
  sistema_operativo: string;
  version_agente: string;
  estado: EstadoAgente;
  enrolado_en: string;
  ultima_conexion_en: string | null;
  revocado_en: string | null;
}

/** Un equipo de la sucursal con el agente local (spec 132). */
export interface Agente {
  id: string;
  nombreEquipo: string;
  sistemaOperativo: string;
  versionAgente: string;
  estado: EstadoAgente;
  ultimaConexionEn: Date | null;
}

export interface CodigoActivacionRespuesta {
  codigo: string;
  vence_en: string;
}

export interface CodigoActivacion {
  codigo: string;
  venceEn: Date;
}

export function filaAAgente(fila: FilaAgenteRespuesta): Agente {
  return {
    id: fila.id,
    nombreEquipo: fila.nombre_equipo,
    sistemaOperativo: fila.sistema_operativo,
    versionAgente: fila.version_agente,
    estado: fila.estado,
    ultimaConexionEn: fila.ultima_conexion_en ? new Date(fila.ultima_conexion_en) : null,
  };
}
