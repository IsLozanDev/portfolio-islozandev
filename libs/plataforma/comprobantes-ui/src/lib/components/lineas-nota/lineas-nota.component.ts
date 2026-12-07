import { Component, computed, input, model } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { LineaComprobante } from '../../models/comprobante-monitor';
import type { Moneda } from '../../models/estado-comprobante';
import { MENSAJES_NOTA_CREDITO, NOMBRES_AFECTACION } from '../../models/mensajes-nota-credito';
import type { LineaLibre, LineaMarcada, TipoNotaCredito } from '../../models/nota-credito';
import { afectacionesDelOrigen, cantidadMaxima, valorVentaDeLinea } from '../../utils/armar-nota-credito';
import { ESCALA_MONTO, formatoCantidad, formatoMonto, recortarDecimales } from '../../utils/monto';

const CANTIDAD_INICIAL = 1;
const PREFIJO_DESCUENTO = '− ';

interface FilaLinea {
  orden: number;
  descripcion: string;
  detalle: string;
  subtotal: string;
  marcada: LineaMarcada | undefined;
  maximo: number;
}

/**
 * Las líneas de la nota según la forma del tipo (spec 58b): solo lectura en la total, casillas con cantidad, descuento
 * o descripción en las por ítem, y la línea libre de las NC 04 y 09.
 */
@Component({
  selector: 'vit-lineas-nota',
  imports: [MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  templateUrl: './lineas-nota.component.html',
})
export class LineasNotaComponent {
  readonly tipo = input.required<TipoNotaCredito>();
  readonly lineas = input.required<readonly LineaComprobante[]>();
  readonly moneda = input.required<Moneda>();
  /** `factura` o `boleta`, para la franja de la forma total. */
  readonly nombreOrigen = input.required<string>();
  readonly marcadas = model.required<readonly LineaMarcada[]>();
  readonly libre = model.required<LineaLibre>();

  protected readonly mensajes = MENSAJES_NOTA_CREDITO;
  protected readonly forma = computed(() => this.tipo().forma);
  protected readonly afectaciones = computed(() => afectacionesDelOrigen(this.lineas()));
  protected readonly filas = computed(() => this.lineas().map((linea) => this.filaDe(linea)));

  protected alternar(fila: FilaLinea, marcar: boolean): void {
    if (!marcar) {
      this.marcadas.update((marcadas) => marcadas.filter((marcada) => marcada.orden !== fila.orden));
      return;
    }
    const nueva: LineaMarcada = { orden: fila.orden, cantidad: CANTIDAD_INICIAL, descuento: '', descripcion: fila.descripcion };
    this.marcadas.update((marcadas) => [...marcadas, nueva]);
  }

  /** `10` → `gravado (10)`; el código tal cual si no tiene nombre. */
  protected nombreAfectacion(codigo: string): string {
    return NOMBRES_AFECTACION[codigo] ?? codigo;
  }

  protected cambiarCantidad(orden: number, cantidad: number): void {
    this.cambiarMarcada(orden, { cantidad });
  }

  protected cambiarDescuento(orden: number, descuento: string): void {
    this.cambiarMarcada(orden, { descuento });
  }

  protected cambiarDescripcion(orden: number, descripcion: string): void {
    this.cambiarMarcada(orden, { descripcion });
  }

  protected cambiarLibre(cambios: Partial<LineaLibre>): void {
    this.libre.update((libre) => ({ ...libre, ...cambios }));
  }

  private cambiarMarcada(orden: number, cambios: Partial<LineaMarcada>): void {
    this.marcadas.update((marcadas) => marcadas.map((marcada) => (marcada.orden === orden ? { ...marcada, ...cambios } : marcada)));
  }

  private filaDe(linea: LineaComprobante): FilaLinea {
    const forma = this.forma();
    const marcada = this.marcadas().find((candidata) => candidata.orden === linea.orden);
    const subtotal = formatoMonto(valorVentaDeLinea(forma, linea, marcada), this.moneda());
    return {
      orden: linea.orden,
      descripcion: linea.descripcion,
      detalle: this.mensajes.detalleLinea(formatoCantidad(linea.cantidad), linea.unidad, formatoMonto(recortarDecimales(linea.valorUnitario, ESCALA_MONTO), this.moneda())),
      subtotal: marcada && forma === 'DESCUENTO' ? `${PREFIJO_DESCUENTO}${subtotal}` : subtotal,
      marcada,
      maximo: cantidadMaxima(linea),
    };
  }
}
