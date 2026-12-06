import type { TenantOperador } from '@vitrina/plataforma/auditoria';
import type { DataSource } from 'typeorm';

// SQL crudo justificado (regla 11): org.tenant_por_codigo es SECURITY DEFINER y lee org.tenant sin tenant en contexto;
// el ORM no llama funciones.
const TENANT_POR_CODIGO = 'SELECT org.tenant_por_codigo($1::varchar) AS id';

export class TenantOperadorNoEncontradoError extends Error {
  override readonly name = 'TenantOperadorNoEncontradoError';
}

/** Id del tenant operador (ORG_TENANT_OPERADOR), donde viven los incidentes (spec 63). No cambia: se lee una vez. */
export class TenantOperadorOrg implements TenantOperador {
  private idLeido: string | null = null;

  constructor(
    private readonly dataSource: Pick<DataSource, 'query'>,
    private readonly codigo: string,
  ) {}

  async id(): Promise<string> {
    this.idLeido ??= await this.leer();
    return this.idLeido;
  }

  private async leer(): Promise<string> {
    const [fila] = (await this.dataSource.query(TENANT_POR_CODIGO, [this.codigo])) as { id: string | null }[];
    if (!fila?.id) throw new TenantOperadorNoEncontradoError(`No existe el tenant operador ${this.codigo}`);
    return fila.id;
  }
}
