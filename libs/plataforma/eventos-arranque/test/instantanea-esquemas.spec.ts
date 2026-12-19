import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EsquemasRechazadosError, RegistrarEsquemas } from '@vitrina/plataforma/eventos';
import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { InstantaneaEsquemasArchivo, leerInstantanea } from '../src/infrastructure/instantanea-esquemas.archivo.js';

const texto = { type: 'string' };
const declarar = (tipo: string, version: number, campos: string[], obligatorios = campos): DeclaracionEvento => ({
  tipo,
  version,
  productor: 'PSI',
  publico: false,
  esquema: { type: 'object', properties: Object.fromEntries(campos.map((campo) => [campo, texto])), required: obligatorios },
});
const CITA_V1 = declarar('cita.creada', 1, ['fecha_hora', 'profesional_id']);
const CITA_V2 = declarar('cita.creada', 2, ['fecha_hora', 'profesional_id', 'modalidad'], ['fecha_hora', 'profesional_id']);
const AGENDA_V1 = declarar('agenda.abierta', 1, ['fecha']);

describe('InstantaneaEsquemasArchivo (eventos:instantanea)', () => {
  let carpeta: string;
  let ruta: string;
  let registrar: RegistrarEsquemas;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'instantanea-'));
    ruta = join(carpeta, 'esquemas-registrados.json');
    await writeFile(ruta, '[]\n');
    registrar = new RegistrarEsquemas(new InstantaneaEsquemasArchivo(ruta));
  });

  afterEach(() => rm(carpeta, { recursive: true, force: true }));

  test('agrega las versiones nuevas ordenadas por tipo y versión; repetirlo no cambia el archivo', async () => {
    const declaraciones = [CITA_V2, CITA_V1, AGENDA_V1];

    expect((await registrar.ejecutar({ declaraciones })).nuevas).toEqual(['agenda.abierta@1', 'cita.creada@1', 'cita.creada@2']);
    const escrito = await readFile(ruta, 'utf8');

    expect(await registrar.ejecutar({ declaraciones })).toEqual({ nuevas: [], sinCambio: 3, soloVerificado: false });
    expect(await readFile(ruta, 'utf8')).toBe(escrito);
    expect(escrito.endsWith(']\n')).toBe(true);
    expect((await leerInstantanea(ruta)).map(({ tipo, version }) => `${tipo}@${version}`)).toEqual(['agenda.abierta@1', 'cita.creada@1', 'cita.creada@2']);
  });

  test('conserva las versiones publicadas que el código ya no declara', async () => {
    await registrar.ejecutar({ declaraciones: [CITA_V1] });
    await registrar.ejecutar({ declaraciones: [CITA_V2] });

    expect(await leerInstantanea(ruta)).toEqual([CITA_V1, CITA_V2]);
  });

  test('una versión publicada que cambió o una incompatible no tocan el archivo', async () => {
    await registrar.ejecutar({ declaraciones: [CITA_V1] });
    const escrito = await readFile(ruta, 'utf8');

    await expect(registrar.ejecutar({ declaraciones: [declarar('cita.creada', 1, ['fecha_hora']), AGENDA_V1] })).rejects.toThrow(EsquemasRechazadosError);
    await expect(registrar.ejecutar({ declaraciones: [declarar('cita.creada', 2, ['fecha_hora']), AGENDA_V1] })).rejects.toThrow('profesional_id CAMPO_OBLIGATORIO_ELIMINADO');
    expect(await readFile(ruta, 'utf8')).toBe(escrito);
  });
});
