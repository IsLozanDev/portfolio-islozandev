import { eventosCli } from './eventos.cli.js';

process.exitCode = await eventosCli(process.argv.slice(2), process.env, console);
