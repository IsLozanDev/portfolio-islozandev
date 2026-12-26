import { Component, computed, input } from '@angular/core';
import { TablaComponent, type ColumnaTabla, type TonoEstado } from '@vitrina/shared/ui';
import { etiquetaDeEjecutor } from '../../models/ejecutores-cancelacion';
import { ETIQUETAS_RESULTADO_CANCELACION, TONOS_RESULTADO_CANCELACION } from '../../models/estados-arco';
import { COLUMNAS_CANCELACION_ARCO, MENSAJES_CANCELACION_ARCO } from '../../models/mensajes-arco';
import type { EjecucionCancelacionArco } from '../../models/solicitud-arco';
import { formatearFechaHora } from '../../utils/formato-arco';
import { textoConteosCancelacion } from '../../utils/resumen-cancelacion';

export interface FilaCancelacionArco {
  sistema: string;
  resultado: string;
  tono: TonoEstado;
  detalle: string;
  ejecutadoEn: string;
  intentos: number;
}

/** En celular: sistema y resultado (spec 68b). El orden es el de la API. */
const COLUMNAS: ColumnaTabla<FilaCancelacionArco>[] = [
  { clave: 'sistema', titulo: COLUMNAS_CANCELACION_ARCO.sistema, movil: 'titulo', ordenable: false },
  { clave: 'resultado', titulo: COLUMNAS_CANCELACION_ARCO.resultado, tono: (fila) => fila.tono, movil: 'estado', ordenable: false },
  { clave: 'detalle', titulo: COLUMNAS_CANCELACION_ARCO.detalle, ordenable: false },
  { clave: 'ejecutadoEn', titulo: COLUMNAS_CANCELACION_ARCO.ejecutadoEn, ordenable: false },
  { clave: 'intentos', titulo: COLUMNAS_CANCELACION_ARCO.intentos, ordenable: false },
];

/** Uno por sistema de plataforma y los de productos que se sumen: no hace falta paginar. */
const FILAS_POR_PAGINA = 10;

/** Resultado de cada sistema en la cancelación de una solicitud ARCO (spec 68b). */
@Component({
  selector: 'vit-seccion-cancelacion-arco',
  imports: [TablaComponent],
  templateUrl: './seccion-cancelacion-arco.component.html',
})
export class SeccionCancelacionArcoComponent {
  readonly cancelacion = input.required<readonly EjecucionCancelacionArco[]>();

  protected readonly columnas = COLUMNAS;
  protected readonly tamanosPagina = [FILAS_POR_PAGINA];
  protected readonly sinEjecutar = MENSAJES_CANCELACION_ARCO.sinEjecutar;
  protected readonly filas = computed(() => this.cancelacion().map(filaDeEjecucion));
}

function filaDeEjecucion(ejecucion: EjecucionCancelacionArco): FilaCancelacionArco {
  return {
    sistema: etiquetaDeEjecutor(ejecucion.ejecutor),
    resultado: ETIQUETAS_RESULTADO_CANCELACION[ejecucion.resultado],
    tono: TONOS_RESULTADO_CANCELACION[ejecucion.resultado],
    detalle: textoConteosCancelacion(ejecucion.detalle),
    ejecutadoEn: formatearFechaHora(ejecucion.ejecutadoEn),
    intentos: ejecucion.intentos,
  };
}
