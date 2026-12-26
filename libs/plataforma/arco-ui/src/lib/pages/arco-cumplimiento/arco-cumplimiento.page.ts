import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router } from '@angular/router';
import { CargandoComponent, CeldaTablaDirective, EstadoVacioComponent, TablaComponent, type ColumnaTabla } from '@vitrina/shared/ui';
import { map } from 'rxjs';
import type { ConteoCumplimientoArco, CumplimientoArco, CumplimientoMensualArco } from '../../models/cumplimiento-arco';
import { COLUMNAS_CUMPLIMIENTO_ARCO, MENSAJES_CUMPLIMIENTO_ARCO, NOMBRES_MESES, textoSinSolicitudesEnAnio, TITULOS_ARCO } from '../../models/mensajes-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { formatearPorcentaje } from '../../utils/formato-arco';
import { anioActualEnPeru } from '../../utils/hoy-en-peru';
import { ANIO_MINIMO_CUMPLIMIENTO, anioValido } from '../../utils/rango-anios';
import { totalAnual } from '../../utils/total-cumplimiento';

export const PARAMETRO_ANIO = 'anio';

/** Lo que muestra cada celda; `esTotal` marca la fila «Total del año». */
export interface FilaCumplimientoArco {
  mes: string;
  total: number;
  enPlazo: number;
  fueraDePlazo: number;
  enCurso: number;
  porcentajeEnPlazo: string;
  esTotal: boolean;
}

/** En celular: mes, total, fuera de plazo y porcentaje (spec 67b). El orden es el del calendario. */
const COLUMNAS: ColumnaTabla<FilaCumplimientoArco>[] = [
  { clave: 'mes', titulo: COLUMNAS_CUMPLIMIENTO_ARCO.mes, movil: 'titulo', ordenable: false },
  { clave: 'total', titulo: COLUMNAS_CUMPLIMIENTO_ARCO.total, movil: 'detalle', ordenable: false },
  { clave: 'enPlazo', titulo: COLUMNAS_CUMPLIMIENTO_ARCO.enPlazo, ordenable: false },
  { clave: 'fueraDePlazo', titulo: COLUMNAS_CUMPLIMIENTO_ARCO.fueraDePlazo, movil: 'detalle', ordenable: false },
  { clave: 'enCurso', titulo: COLUMNAS_CUMPLIMIENTO_ARCO.enCurso, ordenable: false },
  { clave: 'porcentajeEnPlazo', titulo: COLUMNAS_CUMPLIMIENTO_ARCO.porcentajeEnPlazo, movil: 'detalle', ordenable: false },
];

/** Doce meses más la fila de total, en una sola página: la tabla no pagina. */
const FILAS_DE_LA_TABLA = NOMBRES_MESES.length + 1;

/** Cumplimiento mensual de las solicitudes ARCO de un año (spec 67b, pantalla tipo «lista» sin filtros, TR-RNF-116). */
@Component({
  selector: 'vit-arco-cumplimiento',
  imports: [MatButtonModule, MatIconModule, CargandoComponent, CeldaTablaDirective, EstadoVacioComponent, TablaComponent],
  templateUrl: './arco-cumplimiento.page.html',
})
export class ArcoCumplimientoPage {
  private readonly arco = inject(ArcoCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly titulo = TITULOS_ARCO.cumplimiento;
  protected readonly mensajes = MENSAJES_CUMPLIMIENTO_ARCO;
  protected readonly columnas = COLUMNAS;
  protected readonly columnasMovil = COLUMNAS_CUMPLIMIENTO_ARCO;
  protected readonly tamanosPagina = [FILAS_DE_LA_TABLA];

  private readonly anioActual = anioActualEnPeru();
  protected readonly anio = signal(this.anioActual);
  protected readonly hayAnioAnterior = computed(() => this.anio() > ANIO_MINIMO_CUMPLIMIENTO);
  protected readonly hayAnioSiguiente = computed(() => this.anio() < this.anioActual);

  private readonly cumplimiento = signal<CumplimientoArco | null>(null);
  protected readonly cargando = signal(false);
  private readonly total = computed(() => totalAnual(this.cumplimiento()?.meses ?? []));
  /** Tras un error no hay datos: no se muestra la tabla ni el vacío. */
  protected readonly cargado = computed(() => this.cumplimiento() !== null);
  protected readonly sinSolicitudes = computed(() => this.total().total === 0);
  protected readonly textoVacio = computed(() => textoSinSolicitudesEnAnio(this.anio()));
  protected readonly filas = computed(() => {
    const meses = this.cumplimiento()?.meses ?? [];
    return [...meses.map(filaDeMes), filaDe(MENSAJES_CUMPLIMIENTO_ARCO.totalDelAnio, this.total(), true)];
  });
  /** Solo se pinta la respuesta del último año pedido: cambiar rápido de año no la pisa con una vieja. */
  private consultaActual = 0;

  constructor() {
    this.ruta.queryParamMap
      .pipe(
        map((parametros) => anioValido(parametros.get(PARAMETRO_ANIO), this.anioActual)),
        takeUntilDestroyed(),
      )
      .subscribe((anio) => {
        this.anio.set(anio);
        void this.cargar(anio);
      });
  }

  protected irAlAnioAnterior(): void {
    this.navegar(this.anio() - 1);
  }

  protected irAlAnioSiguiente(): void {
    this.navegar(this.anio() + 1);
  }

  private navegar(anio: number): void {
    void this.router.navigate([], { relativeTo: this.ruta, queryParams: { [PARAMETRO_ANIO]: anio } });
  }

  /** El error de red lo avisa el shell: la página queda sin datos. */
  private async cargar(anio: number): Promise<void> {
    const consulta = ++this.consultaActual;
    this.cargando.set(true);
    try {
      const cumplimiento = await this.arco.cumplimiento(anio);
      if (consulta === this.consultaActual) this.cumplimiento.set(cumplimiento);
    } catch {
      if (consulta === this.consultaActual) this.cumplimiento.set(null);
    } finally {
      if (consulta === this.consultaActual) this.cargando.set(false);
    }
  }
}

function filaDeMes(mes: CumplimientoMensualArco): FilaCumplimientoArco {
  return filaDe(NOMBRES_MESES[mes.mes - 1], mes, false);
}

function filaDe(nombre: string, conteo: ConteoCumplimientoArco, esTotal: boolean): FilaCumplimientoArco {
  return {
    mes: nombre,
    total: conteo.total,
    enPlazo: conteo.enPlazo,
    fueraDePlazo: conteo.fueraDePlazo,
    enCurso: conteo.enCurso,
    porcentajeEnPlazo: formatearPorcentaje(conteo.porcentajeEnPlazo),
    esTotal,
  };
}
