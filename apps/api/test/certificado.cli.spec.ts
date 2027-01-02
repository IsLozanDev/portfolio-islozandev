import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { certificadoCli } from '../src/cli/certificado.cli.js';
import { CLAVE_PFX, crearPfx, type DatosPfx } from './support/pfx-de-prueba.js';

const AHORA = new Date('2027-01-02T15:00:00Z');
const DIA_MS = 86_400_000;
const DIAS_POR_VENCER = 30;
const RUC_EMPRESA = '20601234561';
const OTRO_RUC = '20512345678';
const ENV = { FE_CERTIFICADO_CLAVE: CLAVE_PFX };

const enDias = (dias: number) => new Date(AHORA.getTime() + dias * DIA_MS);
const pfx = (cambios: Partial<DatosPfx> = {}) => crearPfx({ ruc: RUC_EMPRESA, emitidoEn: enDias(-2), venceEn: enDias(DIAS_POR_VENCER), ...cambios });

describe('CLI fe:certificado:revisar (SP-20)', () => {
  let carpeta: string;
  let mensajes: { logs: string[]; errores: string[] };

  const escribir = async (contenido: Uint8Array): Promise<string> => {
    const ruta = join(carpeta, 'certificado-del-piloto.pfx');
    await writeFile(ruta, contenido);
    return ruta;
  };
  const revisar = (args: string[], env: NodeJS.ProcessEnv = ENV) => {
    mensajes = { logs: [], errores: [] };
    return certificadoCli(args, env, { log: (mensaje) => mensajes.logs.push(mensaje), error: (mensaje) => mensajes.errores.push(mensaje) }, { now: () => AHORA });
  };
  const sinSecretos = () => {
    const visible = JSON.stringify(mensajes);
    expect(visible).not.toContain(CLAVE_PFX);
    expect(visible).not.toContain('certificado-del-piloto');
  };

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'revisar-certificado-'));
  });

  afterEach(() => rm(carpeta, { recursive: true, force: true }));

  it('vigente y del RUC: 0 con RUC, vencimiento, días y huella', async () => {
    const ruta = await escribir(pfx());
    expect(await revisar([ruta, RUC_EMPRESA])).toBe(0);
    expect(mensajes.errores).toEqual([]);
    expect(mensajes.logs).toEqual([`RUC: ${RUC_EMPRESA}`, 'Vence: 2027-02-01', `Días restantes: ${DIAS_POR_VENCER}`, expect.stringMatching(/^Huella SHA-256: [0-9a-f]{64}$/)]);
    sinSecretos();
  });

  it.each([
    ['de otro RUC', 'CERTIFICADO_OTRO_RUC', () => pfx(), OTRO_RUC],
    ['vencido', 'CERTIFICADO_VENCIDO', () => pfx({ venceEn: enDias(-1) }), RUC_EMPRESA],
    ['con otra clave', 'CLAVE_CERTIFICADO_INCORRECTA', () => pfx({ clave: 'otra-clave' }), RUC_EMPRESA],
    ['que no es .pfx', 'ARCHIVO_CERTIFICADO_INVALIDO', () => new TextEncoder().encode('esto no es un certificado'), RUC_EMPRESA],
  ])('%s: 1 con %s', async (_caso, codigo, contenido, ruc) => {
    expect(await revisar([await escribir(contenido()), ruc])).toBe(1);
    expect(mensajes.logs).toEqual([]);
    expect(mensajes.errores).toEqual([expect.stringMatching(new RegExp(`^${codigo}: `))]);
    sinSecretos();
  });

  it('un archivo que no existe: 1 sin la ruta', async () => {
    expect(await revisar([join(carpeta, 'certificado-del-piloto.pfx'), RUC_EMPRESA])).toBe(1);
    expect(mensajes.errores).toEqual(['ARCHIVO_NO_LEIDO: No se pudo leer el archivo indicado']);
  });

  it('sin FE_CERTIFICADO_CLAVE pide definirla; sin RUC o con la clave como argumento muestra el uso', async () => {
    const ruta = await escribir(pfx());
    expect(await revisar([ruta, RUC_EMPRESA], {})).toBe(1);
    expect(mensajes.errores).toEqual(['Define FE_CERTIFICADO_CLAVE con la clave del certificado.']);
    for (const args of [[ruta], [ruta, RUC_EMPRESA, CLAVE_PFX]]) {
      expect(await revisar(args)).toBe(1);
      expect(mensajes.errores).toEqual(['Uso: fe:certificado:revisar <ruta del .pfx> <RUC>']);
    }
    sinSecretos();
  });
});
