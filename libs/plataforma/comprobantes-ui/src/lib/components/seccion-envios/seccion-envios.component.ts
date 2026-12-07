import { Component, computed, input } from '@angular/core';
import { TablaComponent, type ColumnaTabla, type TonoEstado } from '@vitrina/shared/ui';
import type { DetalleMonitor, IntentoEnvio } from '../../models/comprobante-monitor';
import { ETIQUETAS_RESULTADO_ENVIO, TONOS_RESULTADO_ENVIO } from '../../models/estado-comprobante';
import { MENSAJES_DETALLE_MONITOR } from '../../models/mensajes-monitor';
import { formatoFechaHoraCorta } from '../../utils/fechas';
import { SEPARADOR_DECIMAL } from '../../utils/monto';

interface FilaIntento {
  numero: number;
  fecha: string;
  resultado: string;
  tonoResultado: TonoEstado;
  codigo: string;
  descripcion: string;
  duracion: string;
}

const MILISEGUNDOS_POR_SEGUNDO = 1000;
const DECIMALES_SEGUNDOS = 1;
const TAMANOS_PAGINA_INTENTOS = [10];
const mensajes = MENSAJES_DETALLE_MONITOR;

const COLUMNAS: ColumnaTabla<FilaIntento>[] = [
  { clave: 'numero', titulo: mensajes.numeroIntento, movil: 'titulo' },
  { clave: 'fecha', titulo: mensajes.fecha, movil: 'detalle' },
  { clave: 'resultado', titulo: mensajes.resultado, tono: (fila) => fila.tonoResultado, movil: 'estado' },
  { clave: 'codigo', titulo: mensajes.codigo },
  { clave: 'descripcion', titulo: mensajes.descripcion, movil: 'detalle' },
  { clave: 'duracion', titulo: mensajes.duracion },
];

/** Intentos de envío a SUNAT, del más reciente al más antiguo, con el próximo intento y el plazo de envío. */
@Component({
  selector: 'vit-seccion-envios',
  imports: [TablaComponent],
  templateUrl: './seccion-envios.component.html',
})
export class SeccionEnviosComponent {
  readonly detalle = input.required<DetalleMonitor>();

  protected readonly mensajes = mensajes;
  protected readonly columnas = COLUMNAS;
  protected readonly filas = computed(() => [...this.detalle().intentosEnvio].reverse().map(filaDe));
  protected readonly tamanosPagina = TAMANOS_PAGINA_INTENTOS;
  protected readonly proximoIntento = computed(() => fechaHoraOpcional(this.detalle().proximoIntentoEn));
  protected readonly venceEnvio = computed(() => fechaHoraOpcional(this.detalle().venceEnvioEn));
}

function filaDe(intento: IntentoEnvio): FilaIntento {
  return {
    numero: intento.intento,
    fecha: formatoFechaHoraCorta(intento.enviadoEn),
    resultado: ETIQUETAS_RESULTADO_ENVIO[intento.resultado],
    tonoResultado: TONOS_RESULTADO_ENVIO[intento.resultado],
    codigo: intento.codigo ?? mensajes.sinDato,
    descripcion: intento.descripcion ?? mensajes.sinDato,
    duracion: intento.duracionMs === null ? mensajes.sinDato : formatoDuracion(intento.duracionMs),
  };
}

/** `900` → `0,9 s`. */
function formatoDuracion(duracionMs: number): string {
  return `${(duracionMs / MILISEGUNDOS_POR_SEGUNDO).toFixed(DECIMALES_SEGUNDOS).replace('.', SEPARADOR_DECIMAL)} s`;
}

function fechaHoraOpcional(instanteIso: string | null): string | null {
  return instanteIso ? formatoFechaHoraCorta(instanteIso) : null;
}
