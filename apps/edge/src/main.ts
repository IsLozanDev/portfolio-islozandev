import { leerComando, type Comando } from './cli/argumentos.js';
import { ejecutar } from './cli/ejecutar.js';
import { enrolar } from './cli/enrolar.js';
import { canjearCodigo } from './conexion/canjear-codigo.js';
import { AlmacenCredencial } from './credencial/almacen-credencial.js';
import { carpetaDatos } from './credencial/carpeta-datos.js';
import { VERSION_AGENTE } from './equipo.js';
import { ErrorAgente } from './errores.js';
import { crearRegistro } from './registro.js';
import { ProtectorDpapi } from './windows/protector-dpapi.js';

const almacen = new AlmacenCredencial(carpetaDatos(), new ProtectorDpapi());
const mostrar = (texto: string) => void process.stdout.write(`${texto}\n`);

async function correr(comando: Comando): Promise<void> {
  if (comando.nombre === 'ejecutar') return ejecutar(almacen, crearRegistro(), cierrePorSenal());
  if (comando.nombre === 'estado') return mostrarEstado();
  const { sucursalNombre, agenteId } = await enrolar(comando, { almacen, canjear: canjearCodigo });
  mostrar(`Equipo enrolado en ${sucursalNombre}. Agente ${agenteId}.`);
}

async function mostrarEstado(): Promise<void> {
  const datos = await almacen.datos();
  if (!datos) return mostrar(`Este equipo no está enrolado. Versión ${VERSION_AGENTE}.`);
  mostrar([`Agente:   ${datos.agenteId}`, `Sucursal: ${datos.sucursalNombre}`, `API:      ${datos.url}`, `Versión:  ${VERSION_AGENTE}`].join('\n'));
}

/** WinSW detiene el servicio con Ctrl+C. */
function cierrePorSenal(): AbortSignal {
  const cierre = new AbortController();
  for (const senal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.once(senal, () => cierre.abort());
  return cierre.signal;
}

function mensajeDe(error: unknown): string {
  return error instanceof ErrorAgente ? error.message : `Error inesperado: ${String(error)}`;
}

async function principal(): Promise<void> {
  try {
    await correr(leerComando(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`${mensajeDe(error)}\n`);
    process.exitCode = 1;
  }
}

void principal();
