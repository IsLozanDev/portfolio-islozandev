import { DataSource } from 'typeorm';
import { prepararContenido } from '../src/domain/contenido.js';
import { CAMPOS_ENMASCARADOS } from '../src/domain/enmascarado.js';
import { TAMANO_MAXIMO_JSON_BYTES } from '../src/domain/tamano.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

// PostgreSQL separa con espacios al escribir un objeto y JSON.stringify no. Una cadena suelta mide lo mismo en los dos.
const COMILLAS = 2;
const cadenaDeBytes = (bytes: number): string => 'x'.repeat(bytes - COMILLAS);

describeConDb('Auditoría del contrato de SazónPOS con PostgreSQL 16 (spec SP-04)', () => {
  let base: TempDb;
  let dataSource: DataSource;

  const prepararEnBase = async (contenido: unknown): Promise<unknown> => {
    const [fila] = await dataSource.query('SELECT contrato_rest.preparar_contenido($1::jsonb) AS contenido', [JSON.stringify(contenido)]);
    return fila.contenido;
  };

  beforeAll(async () => {
    base = await createTempDb();
    dataSource = await new DataSource({ type: 'postgres', url: base.url }).initialize();
  }, 120_000);

  afterAll(async () => {
    await dataSource?.destroy();
    await base?.drop();
  });

  it('enmascara las mismas claves que TR-AUD', async () => {
    const [fila] = await dataSource.query('SELECT contrato_rest.campos_enmascarados() AS campos');

    expect([...fila.campos].sort()).toEqual([...CAMPOS_ENMASCARADOS].sort());
  });

  it('deja el contenido igual que TR-AUD, en cualquier nivel y sin distinguir mayúsculas', async () => {
    const claves = CAMPOS_ENMASCARADOS.flatMap((clave) => [clave, clave.toUpperCase()]);
    const sensibles = Object.fromEntries(claves.map((clave) => [clave, { valor: 'secreto' }]));
    const contenido = { ...sensibles, total: 25, vacio: {}, pagos: [sensibles, { monto: 25, nota: null }, 7, [], 'dni'] };

    expect(await prepararEnBase(contenido)).toEqual(prepararContenido(contenido));
  });

  it.each([TAMANO_MAXIMO_JSON_BYTES, TAMANO_MAXIMO_JSON_BYTES + 1])('recorta desde el mismo tamaño que TR-AUD (%i bytes)', async (bytes) => {
    const contenido = cadenaDeBytes(bytes);

    expect(await prepararEnBase(contenido)).toEqual(prepararContenido(contenido));
  });
});
