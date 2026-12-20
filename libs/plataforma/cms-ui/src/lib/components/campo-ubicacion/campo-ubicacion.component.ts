import { Component, DestroyRef, inject, input, signal, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { FormControl } from '@angular/forms';
import { CmsMapaComponent, CONFIG_MAPA, type CoordenadasMapa } from '@vitrina/plataforma/cms-render';
import { merge } from 'rxjs';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { UbicacionNavegadorService } from '../../services/ubicacion-navegador.service';
import { LIMITES_BLOQUE, type FormularioMapa } from '../../utils/formularios-bloque';

/** Seis decimales son unos 10 cm: más que suficiente para un local. */
const FACTOR_SEIS_DECIMALES = 1_000_000;

const redondearCoordenada = (valor: number) => Math.round(valor * FACTOR_SEIS_DECIMALES) / FACTOR_SEIS_DECIMALES;

/**
 * Mapa editable que sincroniza latitud, longitud y zoom con el formulario del bloque «Mapa». Un bloque nuevo abre en
 * la ubicación del navegador (o en Lima) sin marcador: así no se guarda sin querer dónde está quien edita.
 */
@Component({
  selector: 'vit-campo-ubicacion',
  imports: [CmsMapaComponent],
  templateUrl: './campo-ubicacion.component.html',
})
export class CampoUbicacionComponent implements OnInit {
  readonly grupo = input.required<FormularioMapa>();
  readonly colorMarcador = input.required<string>();

  private readonly config = inject(CONFIG_MAPA);
  private readonly ubicacionNavegador = inject(UbicacionNavegadorService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  /** Sin valor mientras se espera la ubicación del navegador. */
  protected readonly centro = signal<CoordenadasMapa | null>(null);
  protected readonly zoom = signal(this.config.zoomPorDefecto);
  protected readonly marcador = signal<CoordenadasMapa | null>(null);

  ngOnInit(): void {
    const guardadas = this.coordenadasDelFormulario();
    if (guardadas) this.abrirEn(guardadas, this.zoomDelFormulario() ?? this.config.zoomConUbicacion);
    else void this.abrirEnElNavegador();
    this.seguirLoQueSeEscribe();
  }

  protected alMoverMarcador({ latitud, longitud }: CoordenadasMapa): void {
    const coordenadas = { latitud: redondearCoordenada(latitud), longitud: redondearCoordenada(longitud) };
    const controles = this.grupo().controls;
    this.fijarSinAvisar(controles.latitud, coordenadas.latitud);
    this.fijarSinAvisar(controles.longitud, coordenadas.longitud);
    this.marcador.set(coordenadas);
  }

  protected alCambiarZoom(zoom: number): void {
    const zoomPermitido = Math.min(LIMITES_BLOQUE.zoomMaximo, Math.max(LIMITES_BLOQUE.zoomMinimo, zoom));
    this.fijarSinAvisar(this.grupo().controls.zoom, zoomPermitido);
    this.zoom.set(zoomPermitido);
  }

  private abrirEn(coordenadas: CoordenadasMapa, zoom: number): void {
    this.llevarMarcadorYCentroA(coordenadas);
    this.zoom.set(zoom);
  }

  private async abrirEnElNavegador(): Promise<void> {
    const ubicacion = await this.ubicacionNavegador.obtener();
    if (this.centro()) return;
    this.zoom.set(ubicacion ? this.config.zoomConUbicacion : this.config.zoomPorDefecto);
    this.centro.set(ubicacion ?? this.config.centroPorDefecto);
  }

  /** Coordenadas válidas escritas a mano mueven el marcador y centran el mapa; un valor inválido no lo mueve. */
  private seguirLoQueSeEscribe(): void {
    const { latitud, longitud, zoom } = this.grupo().controls;
    merge(latitud.valueChanges, longitud.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const coordenadas = this.coordenadasDelFormulario();
        if (coordenadas) this.llevarMarcadorYCentroA(coordenadas);
      });
    zoom.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const zoomEscrito = this.zoomDelFormulario();
      if (zoomEscrito !== null) this.zoom.set(zoomEscrito);
    });
  }

  private llevarMarcadorYCentroA(coordenadas: CoordenadasMapa): void {
    this.marcador.set(coordenadas);
    this.centro.set(coordenadas);
  }

  private coordenadasDelFormulario(): CoordenadasMapa | null {
    const { latitud, longitud } = this.grupo().controls;
    if (latitud.invalid || longitud.invalid || latitud.value === null || longitud.value === null) return null;
    return { latitud: latitud.value, longitud: longitud.value };
  }

  private zoomDelFormulario(): number | null {
    const control = this.grupo().controls.zoom;
    return control.valid ? control.value : null;
  }

  /** Lo que viene del mapa no vuelve a él como si se hubiera escrito: el mapa ya está ahí. */
  private fijarSinAvisar(control: FormControl<number | null>, valor: number): void {
    control.setValue(valor, { emitEvent: false });
    control.markAsDirty();
  }
}
