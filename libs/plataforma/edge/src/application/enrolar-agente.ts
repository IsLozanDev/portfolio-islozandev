import { Agente } from '../domain/agente.js';
import { esCanjeable, hashDeCodigo, type CodigoActivacion } from '../domain/codigo-activacion.js';
import { CodigoInvalidoError } from '../domain/errores.js';
import { LlavePublica } from '../domain/llave-publica.js';
import { ACCIONES_EDGE, ENTIDAD_AUDITADA_AGENTE, publicarEventos, type DependenciasEdge } from './dependencias-edge.js';

export interface EnrolarAgenteComando {
  codigo: string;
  nombreEquipo: string;
  sistemaOperativo: string;
  versionAgente: string;
  llavePublica: Readonly<Record<string, unknown>>;
}

export interface AgenteEnroladoVista {
  agenteId: string;
  sucursalNombre: string;
  horaServidor: Date;
}

/** TR-RF-134: canjea el código por un agente (TR-CA-326 y 327). Repetirlo con la misma llave devuelve el mismo agente. */
export class EnrolarAgente {
  constructor(private readonly dependencias: DependenciasEdge) {}

  async ejecutar(comando: EnrolarAgenteComando): Promise<AgenteEnroladoVista> {
    const { contexto, unidadDeTrabajo, lecturaSinTenant, reloj } = this.dependencias;
    // Antes de mirar el código: una llave mala no lo gasta.
    const llave = LlavePublica.crear(comando.llavePublica);
    const ubicado = await lecturaSinTenant.codigoPorHash(hashDeCodigo(comando.codigo));
    if (!ubicado?.opera) throw new CodigoInvalidoError();

    const { tenantId, sucursalId: branchId, codigoId } = ubicado;
    return contexto.run({ tenantId, branchId }, () =>
      unidadDeTrabajo.run(async () => {
        const { codigos, sucursales } = this.dependencias;
        const codigo = await codigos.porIdParaCanjear(codigoId);
        const sucursal = await sucursales.buscar(branchId);
        if (!codigo || !sucursal) throw new CodigoInvalidoError();

        const agenteId = (await this.agenteDelMismoCanje(codigo, llave)) ?? (await this.canjear(codigo, comando, llave));
        return { agenteId, sucursalNombre: sucursal.nombre, horaServidor: reloj.now() };
      }),
    );
  }

  /** La respuesta del primer canje pudo perderse en la red. */
  private async agenteDelMismoCanje(codigo: CodigoActivacion, llave: LlavePublica): Promise<string | null> {
    if (!codigo.agenteId) return null;
    const agente = await this.dependencias.agentes.porId(codigo.agenteId);
    return agente?.datos.huellaLlave === llave.huella ? agente.id : null;
  }

  private canjear(codigo: CodigoActivacion, comando: EnrolarAgenteComando, llave: LlavePublica): Promise<string> {
    const { contexto, reloj, ids, agentes, codigos, publicador, auditoria } = this.dependencias;
    const ahora = reloj.now();
    if (!esCanjeable(codigo, ahora)) throw new CodigoInvalidoError();

    const { tenantId, sucursalId } = codigo;
    // El equipo no tiene usuario: en la auditoría responde quien generó el código.
    return contexto.run({ tenantId, branchId: sucursalId, actorId: codigo.generadoPor }, async () => {
      const agente = Agente.enrolar({
        id: ids.next(),
        tenantId,
        sucursalId,
        nombreEquipo: comando.nombreEquipo,
        sistemaOperativo: comando.sistemaOperativo,
        versionAgente: comando.versionAgente,
        llave,
        ahora,
      });
      await agentes.insertar(agente);
      if (!(await codigos.marcarUsado(codigo.id, agente.id, ahora))) throw new CodigoInvalidoError();
      await publicarEventos(publicador, agente);
      await auditoria.registrar({
        accion: ACCIONES_EDGE.enrolar,
        entidadTipo: ENTIDAD_AUDITADA_AGENTE,
        entidadId: agente.id,
        despues: { sucursal_id: sucursalId, codigo_id: codigo.id, version_agente: comando.versionAgente },
      });
      return agente.id;
    });
  }
}
