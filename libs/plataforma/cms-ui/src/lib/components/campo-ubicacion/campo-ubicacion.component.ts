import { Component, computed, DestroyRef, inject, input, signal, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { CmsMapaComponent, CONFIG_MAPA, type CoordenadasMapa } from '@vitrina/plataforma/cms-render';
import { merge } from 'rxjs';
import { ErrorCms } from '../../models/error-cms';
import { MENSAJES_BUSQUEDA_UBICACION, MENSAJES_FORMULARIO_BLOQUE, textoLugaresEncontrados } from '../../models/mensajes-pagina';
import type { LugarEncontrado } from '../../models/ubicacion';
import { UbicacionNavegadorService } from '../../services/ubicacion-navegador.service';
import { UbicacionesCliente } from '../../services/ubicaciones.cliente';
import { LIMITES_BLOQUE, type FormularioMapa } from '../../utils/formularios-bloque';

/** Seis decimales son unos 10 cm: más que suficiente para un local. */
const FACTOR_SEIS_DECIMALES = 1_000_000;

const redondearCoordenada = (valor: number) => Math.round(valor * FACTOR_SEIS_DECIMALES) / FACTOR_SEIS_DECIMALES;

/** El mismo mínimo que valida la API (84h): con menos, «Ubicar en el mapa» queda deshabilitado. */
const LARGO_MINIMO_DIRECCION = 5;
const ESTADO_BUSQUEDA_LIMITADA = 429;

interface AvisoBusqueda {
  icono: string;
  texto: string;
}

const AVISO_SIN_RESULTADOS: AvisoBusqueda = { icono: 'search_off', texto: MENSAJES_BUSQUEDA_UBICACION.sinResultados };
const AVISO_LIMITADA: AvisoBusqueda = { icono: 'hourglass_top', texto: MENSAJES_BUSQUEDA_UBICACION.limitada };
const AVISO_NO_DISPONIBLE: AvisoBusqueda = { icono: 'cloud_off', texto: MENSAJES_BUSQUEDA_UBICACION.noDisponible };

/** 429 pide esperar; cualquier otra falla (503, red) deja el clic en el mapa como camino. */
const avisoDeError = (error: unknown): AvisoBusqueda =>
  error instanceof ErrorCms && error.estado === ESTADO_BUSQUEDA_LIMITADA ? AVISO_LIMITADA : AVISO_NO_DISPONIBLE;

/**
 * Mapa editable que sincroniza latitud, longitud y zoom con el formulario del bloque «Mapa». Un bloque nuevo abre en
 * la ubicación del navegador (o en Lima) sin marcador: así no se guarda sin querer dónde está quien edita.
 * «Ubicar en el mapa» (84h) busca la dirección escrita y lleva el marcador al lugar elegido, como un clic.
 */
@Component({
  selector: 'vit-campo-ubicacion',
  imports: [CmsMapaComponent, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './campo-ubicacion.component.html',
})
export class CampoUbicacionComponent implements OnInit {
  readonly grupo = input.required<FormularioMapa>();
  readonly colorMarcador = input.required<string>();

  private readonly config = inject(CONFIG_MAPA);
  private readonly ubicacionNavegador = inject(UbicacionNavegadorService);
  private readonly ubicaciones = inject(UbicacionesCliente);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  /** Sin valor mientras se espera la ubicación del navegador. */
  protected readonly centro = signal<CoordenadasMapa | null>(null);
  protected readonly zoom = signal(this.config.zoomPorDefecto);
  protected readonly marcador = signal<CoordenadasMapa | null>(null);

  protected readonly mensajesBusqueda = MENSAJES_BUSQUEDA_UBICACION;
  private readonly direccion = signal('');
  protected readonly buscando = signal(false);
  /** Solo con dos o más: uno solo se aplica sin preguntar. */
  protected readonly lugares = signal<LugarEncontrado[]>([]);
  protected readonly aviso = signal<AvisoBusqueda | null>(null);
  protected readonly puedeBuscar = computed(() => !this.buscando() && this.direccion().trim().length >= LARGO_MINIMO_DIRECCION);
  protected readonly cuentaLugares = computed(() => (this.lugares().length > 0 ? textoLugaresEncontrados(this.lugares().length) : ''));

  ngOnInit(): void {
    const guardadas = this.coordenadasDelFormulario();
    if (guardadas) this.abrirEn(guardadas, this.zoomDelFormulario() ?? this.config.zoomConUbicacion);
    else void this.abrirEnElNavegador();
    this.seguirLoQueSeEscribe();
    this.seguirLaDireccion();
  }

  protected async buscarDireccion(): Promise<void> {
    if (!this.puedeBuscar()) return;
    this.limpiarBusqueda();
    this.buscando.set(true);
    try {
      this.mostrarLugares(await this.ubicaciones.buscar(this.direccion().trim()));
    } catch (error) {
      this.aviso.set(avisoDeError(error));
    } finally {
      this.buscando.set(false);
    }
  }

  /** Como un clic en el mapa, más el zoom de un local: el marcador ya puesto se mueve sin preguntar. «Cancelar» del panel lo deshace. */
  protected ubicarEn({ latitud, longitud }: LugarEncontrado): void {
    this.cerrarLugares();
    const controles = this.grupo().controls;
    this.fijarSinAvisar(controles.latitud, latitud);
    this.fijarSinAvisar(controles.longitud, longitud);
    this.fijarSinAvisar(controles.zoom, this.config.zoomConUbicacion);
    this.zoom.set(this.config.zoomConUbicacion);
    this.llevarMarcadorYCentroA({ latitud, longitud });
  }

  /** Escape cierra la lista y no llega al panel lateral, que si no se cerraría entero. */
  protected cerrarLugaresConEscape(evento: Event): void {
    evento.stopPropagation();
    this.cerrarLugares();
  }

  protected cerrarLugares(): void {
    this.lugares.set([]);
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

  private mostrarLugares(lugares: LugarEncontrado[]): void {
    const [primero] = lugares;
    if (!primero) this.aviso.set(AVISO_SIN_RESULTADOS);
    else if (lugares.length === 1) this.ubicarEn(primero);
    else this.lugares.set(lugares);
  }

  /** Editar la dirección cierra la lista y borra el aviso de la búsqueda anterior. */
  private seguirLaDireccion(): void {
    const control = this.grupo().controls.direccion;
    this.direccion.set(control.value ?? '');
    control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((direccion) => {
      this.direccion.set(direccion ?? '');
      this.limpiarBusqueda();
    });
  }

  private limpiarBusqueda(): void {
    this.cerrarLugares();
    this.aviso.set(null);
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
