// Arma apps/edge/dist/vitrina-edge-<versión>-win-x64.zip con el agente, Node y WinSW. Corre en cualquier sistema.
// Las descargas quedan en dist/descargas: su SHA-256 se comprueba también al reusarlas.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';

const PAQUETE = 'apps/edge/paquete';
const SALIDA = 'apps/edge/dist';
const DESCARGAS = `${SALIDA}/descargas`;

const { agente, descargas } = JSON.parse(await readFile(`${PAQUETE}/versiones.json`, 'utf8'));
const sha256 = (contenido) => createHash('sha256').update(contenido).digest('hex');

async function descargar(nombre, { url, sha256: esperado }) {
  const ruta = `${DESCARGAS}/${nombre}`;
  const guardado = await readFile(ruta).catch(() => null);
  if (guardado && sha256(guardado) === esperado) return guardado;

  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`${url} respondió ${respuesta.status}`);
  const contenido = Buffer.from(await respuesta.arrayBuffer());
  if (sha256(contenido) !== esperado) throw new Error(`El SHA-256 de ${nombre} no es el de versiones.json`);
  await writeFile(ruta, contenido);
  return contenido;
}

await mkdir(DESCARGAS, { recursive: true });
const binarios = await Promise.all(Object.entries(descargas).map(async ([nombre, descarga]) => [nombre, await descargar(nombre, descarga)]));
const archivos = {
  ...Object.fromEntries(binarios),
  'agente.cjs': await readFile(`${SALIDA}/agente.cjs`),
  'vitrina-edge.xml': await readFile(`${PAQUETE}/servicio.xml`),
  'instalar.ps1': await readFile(`${PAQUETE}/instalar.ps1`),
  'desinstalar.ps1': await readFile(`${PAQUETE}/desinstalar.ps1`),
  'LICENCIAS.txt': await readFile(`${PAQUETE}/LICENCIAS.txt`),
};
const destino = `${SALIDA}/vitrina-edge-${agente}-win-x64.zip`;
const zip = zipSync(archivos);
await writeFile(destino, zip);
console.log(`${destino}\nSHA-256 ${sha256(zip)}`);
