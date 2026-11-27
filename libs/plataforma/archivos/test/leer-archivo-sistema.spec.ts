import { GuardarArchivoSistema } from '../src/application/guardar-archivo-sistema.js';
import { LeerArchivoSistema } from '../src/application/leer-archivo-sistema.js';
import { SolicitarCarga } from '../src/application/solicitar-carga.js';
import { ArchivoNoEncontradoError } from '../src/domain/errores.js';
import { crearDobles, TENANT_A, TENANT_B, type Dobles } from './support/dobles.js';

const XML = new TextEncoder().encode('<Invoice/>');
const ARCHIVO_INEXISTENTE = '00000000-0000-4000-8000-0000000000ff';

describe('LeerArchivoSistema (spec 53)', () => {
  let dobles: Dobles;
  let lectura: LeerArchivoSistema;

  beforeEach(() => {
    dobles = crearDobles();
    lectura = new LeerArchivoSistema(dobles);
  });

  async function guardar(): Promise<string> {
    const { archivoId } = await new GuardarArchivoSistema(dobles).guardar({
      categoria: 'CPE_XML',
      nombreOriginal: 'B002-00000125.xml',
      mime: 'application/xml',
      bytes: XML,
      entidadTipo: 'CPE',
      entidadId: 'C-1',
    });
    return archivoId;
  }

  it('devuelve los bytes de la versión vigente de un archivo DISPONIBLE del tenant', async () => {
    const archivoId = await guardar();

    expect(await lectura.leer(archivoId)).toEqual(XML);
  });

  it('aislamiento: otro tenant no lo lee (TR-CA-205)', async () => {
    const archivoId = await guardar();

    dobles.contexto.alcance = { tenantId: TENANT_B };

    await expect(lectura.leer(archivoId)).rejects.toThrow(ArchivoNoEncontradoError);
    dobles.contexto.alcance = { tenantId: TENANT_A };
    expect(await lectura.leer(archivoId)).toEqual(XML);
  });

  it('un archivo que no existe o que no está DISPONIBLE no se lee', async () => {
    const pendiente = await new SolicitarCarga(dobles).ejecutar({
      categoria: 'DOCUMENTO',
      nombreOriginal: 'contrato.pdf',
      tamano: XML.byteLength,
      mime: 'application/pdf',
      entidadTipo: 'CONTRATO',
      entidadId: 'E-1',
    });

    await expect(lectura.leer(ARCHIVO_INEXISTENTE)).rejects.toThrow(ArchivoNoEncontradoError);
    await expect(lectura.leer(pendiente.archivoId)).rejects.toThrow(ArchivoNoEncontradoError);
  });

  it('si el objeto ya no está en Storage, ArchivoNoEncontradoError', async () => {
    const archivoId = await guardar();
    const [archivo] = dobles.archivos.guardados;
    await dobles.almacen.borrar(archivo.primeraVersion.rutaStorage);

    await expect(lectura.leer(archivoId)).rejects.toThrow(ArchivoNoEncontradoError);
  });
});
