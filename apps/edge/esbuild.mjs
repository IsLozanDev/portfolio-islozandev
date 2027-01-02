// Empaqueta el agente en un solo archivo con todo dentro: en el equipo del local no hay node_modules.
// CommonJS porque socket.io-client arrastra dependencias que usan require.
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { agente } = JSON.parse(await readFile('apps/edge/paquete/versiones.json', 'utf8'));

await build({
  entryPoints: ['apps/edge/src/main.ts'],
  outfile: 'apps/edge/dist/agente.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  alias: { '@vitrina/shared/contracts': './libs/shared/contracts/src/index.ts' },
  define: { VERSION_EMPAQUETADA: JSON.stringify(agente) },
  // Aceleradores nativos opcionales de ws.
  external: ['bufferutil', 'utf-8-validate'],
  logLevel: 'warning',
});
