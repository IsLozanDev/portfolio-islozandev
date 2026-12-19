import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { eventosCli } from '../src/cli/eventos.cli.js';

// Estos casos no llegan a consultar la base: la URL apunta a un puerto cerrado.
const ENV = { DATABASE_URL: 'postgres://nadie:nada@127.0.0.1:1/ninguna' };
const texto = { type: 'string' };
const declarar = (version: number, campos: string[]): DeclaracionEvento => ({
  tipo: 'cita.creada',
  version,
  productor: 'PSI',
  publico: false,
  esquema: { type: 'object', properties: Object.fromEntries(campos.map((campo) => [campo, texto])), required: ['fecha_hora'] },
});
const CITA_V1 = declarar(1, ['fecha_hora']);
const CITA_V2 = declarar(2, ['fecha_hora', 'modalidad']);

describe('CLI eventos (spec 72)', () => {
  let carpeta: string;
  let rutaInstantanea: string;
  const salida = () => {
    const registro = { logs: [] as string[], errores: [] as string[], log: (mensaje: string) => registro.logs.push(mensaje), error: (mensaje: string) => registro.errores.push(mensaje) };
    return registro;
  };

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'eventos-cli-'));
    rutaInstantanea = join(carpeta, 'esquemas-registrados.json');
    await writeFile(rutaInstantanea, '[]\n');
  });

  afterEach(() => rm(carpeta, { recursive: true, force: true }));

  it('sin comando o con uno desconocido muestra el uso y sale con 1', async () => {
    const sinComando = salida();
    const desconocido = salida();

    expect(await eventosCli([], ENV, sinComando)).toBe(1);
    expect(await eventosCli(['borrar'], ENV, desconocido)).toBe(1);
    expect(sinComando.errores).toEqual(['Uso: eventos registrar [--verificar] [--remoto] | eventos instantanea']);
    expect(desconocido.errores).toEqual(sinComando.errores);
  });

  it('registrar sin --remoto usa DATABASE_URL aunque exista DATABASE_MIGRATION_URL', async () => {
    const registro = salida();

    expect(await eventosCli(['registrar'], { DATABASE_MIGRATION_URL: 'postgres://x@remoto/db' }, registro)).toBe(1);
    expect(registro.errores).toEqual(['Falta DATABASE_URL. Copia .env.example a .env.']);
  });

  it('registrar --remoto exige DATABASE_MIGRATION_URL e imprime el destino sin la clave', async () => {
    const sinVariable = salida();
    const conVariable = salida();
    const env = { DATABASE_MIGRATION_URL: 'postgres://nadie:nada@127.0.0.1:1/postgres' };

    expect(await eventosCli(['registrar', '--remoto'], ENV, sinVariable)).toBe(1);
    expect(await eventosCli(['registrar', '--remoto'], env, conVariable, { declaraciones: [CITA_V1] })).toBe(1);
    expect(sinVariable.errores).toEqual(['Falta DATABASE_MIGRATION_URL. Copia .env.example a .env.']);
    expect(conVariable.logs).toEqual(['Destino remoto: 127.0.0.1:1/postgres']);
    expect(conVariable.errores).toHaveLength(1);
    expect(conVariable.errores[0]).toMatch(/^Error al registrar los esquemas de evento: /);
    expect([...conVariable.logs, ...conVariable.errores].join()).not.toContain('nada');
  });

  it('instantanea agrega las versiones nuevas y la segunda corrida informa 0 cambios', async () => {
    const primera = salida();
    const segunda = salida();
    const opciones = { declaraciones: [CITA_V1, CITA_V2], rutaInstantanea };

    expect(await eventosCli(['instantanea'], {}, primera, opciones)).toBe(0);
    expect(await eventosCli(['instantanea'], {}, segunda, opciones)).toBe(0);
    expect(primera.logs.map((linea) => JSON.parse(linea))).toEqual([{ cambios: 2, nuevas: ['cita.creada@1', 'cita.creada@2'], sin_cambio: 0, solo_verificado: false }]);
    expect(segunda.logs.map((linea) => JSON.parse(linea))).toEqual([{ cambios: 0, nuevas: [], sin_cambio: 2, solo_verificado: false }]);
    expect(JSON.parse(await readFile(rutaInstantanea, 'utf8'))).toEqual([CITA_V1, CITA_V2]);
  });

  it('una versión publicada que cambió sale con 1, nombra el tipo y la versión y no toca el archivo', async () => {
    await eventosCli(['instantanea'], {}, salida(), { declaraciones: [CITA_V1], rutaInstantanea });
    const antes = await readFile(rutaInstantanea, 'utf8');
    const registro = salida();

    expect(await eventosCli(['instantanea'], {}, registro, { declaraciones: [declarar(1, ['fecha_hora', 'modalidad'])], rutaInstantanea })).toBe(1);
    expect(registro.errores).toEqual([expect.stringMatching(/^ESQUEMAS_RECHAZADOS: .*cita\.creada@1 DIFIERE/)]);
    expect(registro.logs).toEqual([]);
    expect(await readFile(rutaInstantanea, 'utf8')).toBe(antes);
  });
});
