import { spawn } from 'node:child_process';
import { join } from 'node:path';

const LIMITE_MS = 30_000;

/** Un programa de System32 por su ruta completa: el PATH no decide cuál se ejecuta. */
export const programaDelSistema = (...ruta: string[]): string => join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', ...ruta);

/** Devuelve la salida estándar. `entrada` va por la entrada estándar: los argumentos se ven en el administrador de tareas. */
export function ejecutarComando(programa: string, argumentos: readonly string[], entrada = ''): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const proceso = spawn(programa, argumentos, { windowsHide: true, timeout: LIMITE_MS, stdio: ['pipe', 'pipe', 'ignore'] });
    let salida = '';
    proceso.stdout.setEncoding('utf8').on('data', (parte: string) => (salida += parte));
    proceso.once('error', rechazar);
    proceso.once('close', (codigo) => (codigo === 0 ? resolver(salida) : rechazar(new Error(`${programa} terminó con ${codigo ?? 'una señal'}`))));
    // Si el programa cierra antes de leer, el fallo ya lo informa su código de salida.
    proceso.stdin.on('error', () => undefined);
    proceso.stdin.end(entrada);
  });
}
