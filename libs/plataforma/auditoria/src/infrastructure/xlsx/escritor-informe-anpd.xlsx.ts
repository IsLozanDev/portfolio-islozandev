import ExcelJS from 'exceljs';
import type { TenantAfectado } from '../../application/ports/datos-tenants-afectados.port.js';
import type { EscritorInformeAnpd, InformeAnpd } from '../../application/ports/escritor-informe-anpd.port.js';
import { PLAZO_NOTIFICACION_HORAS } from '../../domain/incidente/estados-incidente.js';
import { fechaLima } from './escritor-auditoria.xlsx.js';

const HOJA_INCIDENTE = 'Incidente';
const HOJA_TENANTS = 'Tenants afectados';
const ANCHO_CAMPO = 34;
const ANCHO_VALOR = 90;
const ANCHO_TENANT = 40;
const ANCHO_RUC = 14;
const SIN_DATO = '—';
const SEPARADOR_CATEGORIAS = ', ';

type FilaCampo = readonly [campo: string, valor: string];

/**
 * Informe para presentar a la ANPD (TR-RF-091): hoja «Incidente» con un campo por fila y hoja «Tenants afectados» con
 * razón social y RUC. Fechas en hora de Perú. Es un solo incidente: el libro se arma en memoria y se escribe de una vez.
 */
export class EscritorInformeAnpdXlsx implements EscritorInformeAnpd {
  async escribir(informe: InformeAnpd, destino: NodeJS.WritableStream): Promise<void> {
    const libro = new ExcelJS.Workbook();
    agregarHojaIncidente(libro, informe);
    agregarHojaTenants(libro, informe.tenantsAfectados);
    await libro.xlsx.write(destino as never);
    destino.end();
  }
}

function agregarHojaIncidente(libro: ExcelJS.Workbook, informe: InformeAnpd): void {
  const hoja = libro.addWorksheet(HOJA_INCIDENTE);
  hoja.columns = [
    { header: 'Campo', key: 'campo', width: ANCHO_CAMPO },
    { header: 'Valor', key: 'valor', width: ANCHO_VALOR },
  ];
  hoja.getRow(1).font = { bold: true };
  for (const [campo, valor] of camposDelIncidente(informe)) hoja.addRow({ campo, valor });
  hoja.getColumn('valor').alignment = { wrapText: true, vertical: 'top' };
}

function camposDelIncidente({ incidente, tenantsAfectados, generadoEn }: InformeAnpd): FilaCampo[] {
  const datos = incidente.datos;
  return [
    ['Código', datos.codigo],
    ['Estado', datos.estado],
    ['Origen', datos.origen],
    ['Fecha de conocimiento (hora de Perú)', fechaOVacio(datos.fechaConocimiento)],
    [`Vence el plazo de ${PLAZO_NOTIFICACION_HORAS} h (hora de Perú)`, fechaOVacio(incidente.venceEn)],
    ['Notificado a la ANPD (hora de Perú)', fechaOVacio(datos.notificadoAnpdEn)],
    ['Justificación de la demora', datos.justificacionTardia ?? SIN_DATO],
    ['Descripción', datos.descripcion],
    ['Tenants afectados', String(tenantsAfectados.length)],
    ['Categorías de datos', datos.categoriasDatos.join(SEPARADOR_CATEGORIAS) || SIN_DATO],
    ['Titulares estimados', datos.titularesEstimados === null ? SIN_DATO : String(datos.titularesEstimados)],
    ['Medidas adoptadas', datos.medidas ?? SIN_DATO],
    ['Registrado el (hora de Perú)', fechaLima(datos.creadoEn)],
    ['Informe generado el (hora de Perú)', fechaLima(generadoEn)],
  ];
}

function agregarHojaTenants(libro: ExcelJS.Workbook, tenants: readonly TenantAfectado[]): void {
  const hoja = libro.addWorksheet(HOJA_TENANTS);
  hoja.columns = [
    { header: 'Razón social', key: 'razonSocial', width: ANCHO_TENANT },
    { header: 'RUC', key: 'ruc', width: ANCHO_RUC },
    { header: 'Cuenta', key: 'nombre', width: ANCHO_TENANT },
  ];
  hoja.getRow(1).font = { bold: true };
  for (const tenant of tenants) hoja.addRow({ razonSocial: tenant.razonSocial ?? SIN_DATO, ruc: tenant.ruc ?? SIN_DATO, nombre: tenant.nombre });
}

function fechaOVacio(instante: Date | null): string {
  return instante ? fechaLima(instante) : SIN_DATO;
}
