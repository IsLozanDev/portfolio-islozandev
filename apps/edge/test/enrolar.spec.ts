import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SolicitudEnrolamiento } from '@vitrina/shared/contracts';
import { enrolar } from '../src/cli/enrolar.js';
import { LlaveYaUsadaError } from '../src/conexion/canjear-codigo.js';
import { ErrorAgente } from '../src/errores.js';
import { crearAlmacen } from './support/almacen.js';

const URL_API = 'https://api.vitrina.test';
const opciones = { codigo: 'K7M2Q9XP', url: URL_API, equipo: 'CAJA-PC', reemplazar: false };
const respuesta = { agente_id: 'agente-1', sucursal_nombre: 'Huancayo', hora_servidor: '2027-01-02T15:00:00.000Z' };

describe('enrolar', () => {
  let entorno: Awaited<ReturnType<typeof crearAlmacen>>;
  const enviadas: SolicitudEnrolamiento[] = [];
  const canjear = (...resultados: (Error | typeof respuesta)[]) => async (_url: string, solicitud: SolicitudEnrolamiento) => {
    enviadas.push(solicitud);
    const resultado = resultados.shift() ?? respuesta;
    if (resultado instanceof Error) throw resultado;
    return resultado;
  };

  beforeEach(async () => {
    entorno = await crearAlmacen();
    enviadas.length = 0;
  });
  afterEach(() => entorno.borrar());

  it('guarda la credencial con la llave cifrada y sin el código, y borra las llaves pendientes', async () => {
    const { almacen, ruta } = entorno;
    await enrolar(opciones, { almacen, canjear: canjear() });
    expect(await readdir(ruta)).toEqual(['credencial.json']);
    const contenido = await readFile(join(ruta, 'credencial.json'), 'utf8');
    expect(JSON.parse(contenido)).toEqual({ agenteId: 'agente-1', sucursalNombre: 'Huancayo', url: URL_API, llaveCifrada: expect.stringMatching(/^cifrado:/) });
    expect(contenido).not.toContain('K7M2Q9XP');
    expect((await almacen.credencial())?.llavePrivada).toMatchObject({ x: enviadas[0]?.llave_publica.x, d: expect.any(String) });
    expect(enviadas[0]?.llave_publica).not.toHaveProperty('d');
  });

  it('si el canje falla por red, repetirlo usa la misma llave', async () => {
    const { almacen, ruta } = entorno;
    await expect(enrolar(opciones, { almacen, canjear: canjear(new ErrorAgente('sin red')) })).rejects.toThrow('sin red');
    expect(await readdir(ruta)).toEqual(['pendiente.json']);
    await enrolar(opciones, { almacen, canjear: canjear() });
    expect(enviadas[1]?.llave_publica).toEqual(enviadas[0]?.llave_publica);
  });

  it('si la llave pendiente ya enroló con otro código, crea otra y reintenta una vez', async () => {
    const { almacen } = entorno;
    await expect(enrolar(opciones, { almacen, canjear: canjear(new ErrorAgente('sin red')) })).rejects.toThrow('sin red');
    await enrolar({ ...opciones, codigo: 'NUEVOCOD' }, { almacen, canjear: canjear(new LlaveYaUsadaError()) });
    expect(enviadas).toHaveLength(3);
    expect(enviadas[2]?.llave_publica).not.toEqual(enviadas[1]?.llave_publica);
    expect((await almacen.credencial())?.llavePrivada.x).toBe(enviadas[2]?.llave_publica.x);
  });

  it('si las llaves pendientes no se descifran, enrola con otras', async () => {
    const { almacen, ruta } = entorno;
    await writeFile(join(ruta, 'pendiente.json'), JSON.stringify({ publica: {}, llaveCifrada: 'de otro equipo' }));
    await enrolar(opciones, { almacen, canjear: canjear() });
    expect(enviadas[0]?.llave_publica).toMatchObject({ kty: 'EC', crv: 'P-256' });
    expect(await readdir(ruta)).toEqual(['credencial.json']);
  });

  it('una llave nueva rechazada no se reintenta', async () => {
    await expect(enrolar(opciones, { almacen: entorno.almacen, canjear: canjear(new LlaveYaUsadaError()) })).rejects.toThrow(LlaveYaUsadaError);
    expect(enviadas).toHaveLength(1);
  });

  it('ya enrolado se niega sin gastar el código, salvo con --reemplazar', async () => {
    const { almacen } = entorno;
    await enrolar(opciones, { almacen, canjear: canjear() });
    await expect(enrolar(opciones, { almacen, canjear: canjear() })).rejects.toThrow('ya está enrolado en Huancayo');
    expect(enviadas).toHaveLength(1);
    await enrolar({ ...opciones, reemplazar: true }, { almacen, canjear: canjear({ ...respuesta, agente_id: 'agente-2' }) });
    expect((await almacen.datos())?.agenteId).toBe('agente-2');
  });

  it('si el reemplazo falla, la credencial anterior sigue', async () => {
    const { almacen } = entorno;
    await enrolar(opciones, { almacen, canjear: canjear() });
    await expect(enrolar({ ...opciones, reemplazar: true }, { almacen, canjear: canjear(new ErrorAgente('Código inválido o usado')) })).rejects.toThrow();
    expect((await almacen.datos())?.agenteId).toBe('agente-1');
  });

  it('una llave que no se puede descifrar explica qué hacer', async () => {
    await enrolar(opciones, { almacen: entorno.almacen, canjear: canjear() });
    const deOtroEquipo = { cifrar: async () => '', descifrar: async () => Promise.reject(new Error('DPAPI')) };
    const { almacen, borrar } = await crearAlmacen(deOtroEquipo);
    await almacen.guardar({ agenteId: 'a', sucursalNombre: 'b', url: URL_API, llavePrivada: {} });
    await expect(almacen.credencial()).rejects.toThrow('--reemplazar');
    await borrar();
  });
});
