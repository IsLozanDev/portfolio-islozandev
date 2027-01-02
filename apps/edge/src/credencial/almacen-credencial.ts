import type { JsonWebKey } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ErrorAgente } from '../errores.js';
import type { CarpetaDatos } from './carpeta-datos.js';
import type { ParDeLlaves } from './llaves.js';
import type { Protector } from './protector.js';

const ARCHIVO_CREDENCIAL = 'credencial.json';
const ARCHIVO_PENDIENTE = 'pendiente.json';

/** Lo que se puede mostrar. */
export interface DatosCredencial {
  agenteId: string;
  sucursalNombre: string;
  url: string;
}

export interface Credencial extends DatosCredencial {
  llavePrivada: JsonWebKey;
}

/** Los archivos llevan el contenido con la llave cifrada. */
type ConLlaveCifrada<T> = T & { llaveCifrada: string };

/** La credencial del equipo y las llaves de un enrolamiento sin terminar. */
export class AlmacenCredencial {
  constructor(
    private readonly carpeta: CarpetaDatos,
    private readonly protector: Protector,
  ) {}

  preparar(): Promise<void> {
    return this.carpeta.preparar();
  }

  async datos(): Promise<DatosCredencial | null> {
    const guardada = await this.leer<DatosCredencial>(ARCHIVO_CREDENCIAL);
    return guardada && { agenteId: guardada.agenteId, sucursalNombre: guardada.sucursalNombre, url: guardada.url };
  }

  async credencial(): Promise<Credencial | null> {
    const guardada = await this.leer<DatosCredencial>(ARCHIVO_CREDENCIAL);
    if (!guardada) return null;
    const { llaveCifrada, ...datos } = guardada;
    return { ...datos, llavePrivada: await this.descifrar(llaveCifrada) };
  }

  /** Cierra el enrolamiento: la llave pendiente pasa a ser la del equipo. */
  async guardar({ llavePrivada, ...datos }: Credencial): Promise<void> {
    await this.escribir(ARCHIVO_CREDENCIAL, { ...datos, llaveCifrada: await this.cifrar(llavePrivada) });
    await rm(this.rutaDe(ARCHIVO_PENDIENTE), { force: true });
  }

  /**
   * Las llaves de un canje cuya respuesta no llegó: repetirlo con ellas devuelve el mismo agente. Si no se descifran, por ejemplo
   * en una carpeta copiada de otro equipo, no sirven: se sigue con llaves nuevas.
   */
  async llavesPendientes(): Promise<ParDeLlaves | null> {
    const pendiente = await this.leer<Pick<ParDeLlaves, 'publica'>>(ARCHIVO_PENDIENTE);
    if (!pendiente) return null;
    try {
      return { publica: pendiente.publica, privada: await this.descifrar(pendiente.llaveCifrada) };
    } catch {
      return null;
    }
  }

  async guardarPendientes({ publica, privada }: ParDeLlaves): Promise<void> {
    await this.escribir(ARCHIVO_PENDIENTE, { publica, llaveCifrada: await this.cifrar(privada) });
  }

  private cifrar(llave: JsonWebKey): Promise<string> {
    return this.protector.cifrar(JSON.stringify(llave));
  }

  private async descifrar(llaveCifrada: string): Promise<JsonWebKey> {
    try {
      return JSON.parse(await this.protector.descifrar(llaveCifrada)) as JsonWebKey;
    } catch {
      throw new ErrorAgente('No se pudo leer la llave de este equipo. Si la credencial se copió de otro, enrola este con un código nuevo y --reemplazar.');
    }
  }

  private async leer<T>(archivo: string): Promise<ConLlaveCifrada<T> | null> {
    try {
      return JSON.parse(await readFile(this.rutaDe(archivo), 'utf8')) as ConLlaveCifrada<T>;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw new ErrorAgente(`No se pudo leer ${this.rutaDe(archivo)}. Ejecuta el comando como administrador.`);
    }
  }

  /** Escribe aparte y renombra: un corte de luz no deja el archivo a medias. */
  private async escribir(archivo: string, contenido: object): Promise<void> {
    const temporal = this.rutaDe(`${archivo}.tmp`);
    await writeFile(temporal, JSON.stringify(contenido), { mode: 0o600, flush: true });
    await rename(temporal, this.rutaDe(archivo));
  }

  private rutaDe(archivo: string): string {
    return join(this.carpeta.ruta, archivo);
  }
}
