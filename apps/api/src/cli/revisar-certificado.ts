import 'reflect-metadata';
import { certificadoCli } from './certificado.cli.js';

process.exitCode = await certificadoCli(process.argv.slice(2), process.env, console);
