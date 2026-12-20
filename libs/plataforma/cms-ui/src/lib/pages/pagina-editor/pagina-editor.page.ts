import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MARCA_RENDER_POR_DEFECTO, MARCO_RENDER_VACIO } from '@vitrina/plataforma/cms-render';
import { SesionService } from '@vitrina/shared/auth';
import {
  AccionesFormularioComponent,
  AvisosService,
  CargandoComponent,
  ChipEstadoComponent,
  MensajeValidacionPipe,
  PanelLateralService,
  type ConCambiosSinGuardar,
} from '@vitrina/shared/ui';
import { firstValueFrom, map } from 'rxjs';
import { LONGITUD_MAXIMA_TITULO, LONGITUD_MINIMA_TITULO } from '../../components/panel-crear-pagina/panel-crear-pagina.component';
import { ListaBloquesComponent, type MovimientoBloque } from '../../components/lista-bloques/lista-bloques.component';
import { VistaPreviaPaginaComponent } from '../../components/vista-previa-pagina/vista-previa-pagina.component';
import { PanelBloqueComponent, type BloqueDelPanel, type DatosPanelBloque } from '../../components/panel-bloque/panel-bloque.component';
import { nombresDeTipos, presentacionDe } from '../../models/catalogo-bloques';
import { aErrorCms, type ErrorCms } from '../../models/error-cms';
import { ETIQUETA_CAMBIOS_SIN_PUBLICAR, ETIQUETA_PORTADA, ETIQUETAS_ESTADO_PAGINA, TONO_CAMBIOS_SIN_PUBLICAR, TONOS_ESTADO_PAGINA } from '../../models/estado-pagina';
import {
  CODIGOS_ERROR_PAGINA,
  MENSAJES_CONFIRMAR_EDITOR,
  MENSAJES_CONFIRMAR_PAGINA,
  MENSAJES_EDITOR_PAGINA,
  MENSAJES_SLUG,
  MENSAJES_VISTA_PREVIA,
  textoBloqueInvalido,
  textoSlugDePortada,
} from '../../models/mensajes-pagina';
import type { PaginaDetalle, SitioDePaginas, TipoBloque } from '../../models/pagina';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { CONSULTA_SITIO, PARAMETRO_PAGINA_ID } from '../../models/rutas-pagina';
import { BLOQUES_MAXIMOS, BorradorPaginaService } from '../../services/borrador-pagina.service';
import { FuentesGoogleService } from '../../services/fuentes-google.service';
import { ImagenesPaginaService } from '../../services/imagenes-pagina.service';
import { PaginasCliente } from '../../services/paginas.cliente';
import { accionesDe, slugEditable, tieneCambiosSinPublicar } from '../../utils/acciones-pagina';
import { esConflictoDeVersion, mensajeErrorPagina } from '../../utils/error-pagina';
import type { ColoresMarca } from '../../utils/fondo-bloque';
import { LONGITUD_MAXIMA_SLUG, validadorSlug } from '../../utils/slug';

/** Bajo este ancho las dos columnas no caben lado a lado y pasan a pestañas. */
const CONSULTA_PESTANAS = '(max-width: 1023.98px)';
const RUTA_PORTADA = '/';

export type PestanaEditor = 'contenido' | 'vista';

/** Editor de una página: datos, bloques, vista previa y acciones de publicación (spec 84b, UI de TR-RF-120). */
@Component({
  selector: 'vit-pagina-editor',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    RouterLink,
    AccionesFormularioComponent,
    CargandoComponent,
    ChipEstadoComponent,
    MensajeValidacionPipe,
    ListaBloquesComponent,
    NgTemplateOutlet,
    VistaPreviaPaginaComponent,
  ],
  providers: [BorradorPaginaService, ImagenesPaginaService],
  templateUrl: './pagina-editor.page.html',
  styleUrl: './pagina-editor.page.css',
})
export class PaginaEditorPage implements ConCambiosSinGuardar {
  private readonly paginasCliente = inject(PaginasCliente);
  private readonly avisos = inject(AvisosService);
  private readonly panel = inject(PanelLateralService);
  protected readonly imagenes = inject(ImagenesPaginaService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly paginaId = this.ruta.snapshot.paramMap.get(PARAMETRO_PAGINA_ID) ?? '';
  protected readonly borrador = inject(BorradorPaginaService);

  protected readonly mensajes = MENSAJES_EDITOR_PAGINA;
  protected readonly mensajesVista = MENSAJES_VISTA_PREVIA;
  protected readonly conPestanas = toSignal(
    inject(BreakpointObserver)
      .observe(CONSULTA_PESTANAS)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );
  protected readonly pestana = signal<PestanaEditor>('contenido');
  protected readonly bloqueSeleccionado = signal<string | null>(null);
  protected readonly etiquetaPortada = ETIQUETA_PORTADA;
  protected readonly etiquetaCambiosSinPublicar = ETIQUETA_CAMBIOS_SIN_PUBLICAR;
  protected readonly tonoCambios = TONO_CAMBIOS_SIN_PUBLICAR;
  protected readonly bloquesMaximos = BLOQUES_MAXIMOS;
  protected readonly longitudMaximaTitulo = LONGITUD_MAXIMA_TITULO;
  protected readonly longitudMaximaSlug = LONGITUD_MAXIMA_SLUG;
  protected readonly editable = inject(SesionService).tiene(PERMISOS_CMS_UI.editarPaginas);
  protected readonly datos = inject(NonNullableFormBuilder).group({
    titulo: ['', [Validators.required, Validators.minLength(LONGITUD_MINIMA_TITULO), Validators.maxLength(LONGITUD_MAXIMA_TITULO)]],
    slug: ['', validadorSlug],
  });

  protected readonly sitio = signal<SitioDePaginas | null>(null);
  private readonly tiposDinamicos = signal<readonly TipoBloque[]>([]);
  protected readonly nombresDinamicos = computed(() => nombresDeTipos(this.tiposDinamicos()));
  protected readonly cargando = signal(true);
  protected readonly procesando = signal(false);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly versionObsoleta = signal(false);

  protected readonly pagina = this.borrador.pagina;
  protected readonly marca = computed(() => this.sitio()?.marca ?? MARCA_RENDER_POR_DEFECTO);
  protected readonly marcoSitio = computed(() => this.sitio()?.marco ?? MARCO_RENDER_VACIO);
  /** Como la resuelve la API: la portada en `/`, las demás en `/<slug>`. */
  protected readonly rutaPagina = computed(() => {
    const pagina = this.pagina();
    if (!pagina) return null;
    return pagina.esPortada ? RUTA_PORTADA : `/${pagina.slug}`;
  });
  protected readonly estado = computed(() => {
    const pagina = this.pagina();
    return pagina ? { texto: ETIQUETAS_ESTADO_PAGINA[pagina.estado], tono: TONOS_ESTADO_PAGINA[pagina.estado] } : null;
  });
  protected readonly cambiosSinPublicar = computed(() => {
    const pagina = this.pagina();
    return pagina !== null && tieneCambiosSinPublicar(pagina);
  });
  protected readonly acciones = computed(() => {
    const pagina = this.pagina();
    return pagina ? accionesDe(pagina) : null;
  });
  protected readonly slugFijo = computed(() => {
    const pagina = this.pagina();
    return pagina !== null && !slugEditable(pagina);
  });
  protected readonly ayudaSlug = computed(() => {
    const pagina = this.pagina();
    if (pagina?.esPortada) return `${this.mensajes.ayudaSlugFijo} ${textoSlugDePortada(this.sitio()?.host ?? '')}`;
    return this.slugFijo() ? this.mensajes.ayudaSlugFijo : this.mensajes.ayudaSlugEditable;
  });
  /** Hay algo que publicar si hay cambios locales, un borrador guardado o la página está despublicada. */
  protected readonly puedePublicar = computed(
    () => this.borrador.bloques().length > 0 && (this.borrador.hayCambios() || (this.acciones()?.publicar ?? false)),
  );

  constructor() {
    this.datos.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const { titulo, slug } = this.datos.getRawValue();
      this.borrador.cambiarDatos(titulo, slug);
    });
    effect(() => this.ajustarCampos(this.slugFijo()));
    inject(FuentesGoogleService).cargar();
    void this.iniciar();
  }

  tieneCambiosSinGuardar(): boolean {
    return this.borrador.hayCambios();
  }

  protected mensajeSlug(): string {
    const errores = this.datos.controls.slug.errors;
    return errores ? (MENSAJES_SLUG[errores['slug'] as string] ?? '') : '';
  }

  /** Clic en la vista previa: con pestañas, vuelve a «Contenido» para ver la fila resaltada. */
  protected seleccionarBloque(bloqueId: string): void {
    this.bloqueSeleccionado.set(bloqueId);
    if (this.conPestanas()) this.pestana.set('contenido');
  }

  protected moverBloque(movimiento: MovimientoBloque): void {
    this.borrador.mover(movimiento.desde, movimiento.hasta);
  }

  protected async agregarBloque(): Promise<void> {
    const bloque = await this.abrirPanelBloque(null);
    if (bloque) this.borrador.agregar(bloque.tipo, bloque.contenido, bloque);
  }

  protected async editarBloque(indice: number): Promise<void> {
    const actual = this.borrador.bloques()[indice];
    if (!actual) return;
    const bloque = await this.abrirPanelBloque(indice, { tipo: actual.tipo, contenido: actual.contenido, ancla: actual.ancla, fondo: actual.fondo });
    if (bloque) this.borrador.cambiar(indice, bloque.contenido, bloque);
  }

  protected quitarBloque(indice: number): void {
    this.borrador.quitar(indice);
  }

  protected descartarCambios(): void {
    this.borrador.descartarCambios();
    this.reiniciarDatos();
    this.limpiarErrores();
  }

  protected async guardar(): Promise<void> {
    await this.guardarBorrador(true);
  }

  /** Con cambios locales guarda primero; si el guardado falla, no publica. */
  protected async publicar(): Promise<void> {
    const pagina = this.pagina();
    if (!pagina || this.procesando()) return;
    const confirmado = await this.avisos.confirmar({
      titulo: MENSAJES_CONFIRMAR_PAGINA.publicarTitulo(this.borrador.titulo() || pagina.titulo),
      texto: MENSAJES_CONFIRMAR_PAGINA.publicarTexto,
      textoConfirmar: this.mensajes.publicar,
    });
    if (!confirmado) return;
    if (this.borrador.hayCambios() && !(await this.guardarBorrador(false))) return;
    await this.ejecutar(() => this.paginasCliente.publicar(this.paginaId, this.borrador.pagina()?.version ?? pagina.version), this.mensajes.publicada);
  }

  protected async descartarBorrador(): Promise<void> {
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_CONFIRMAR_EDITOR.descartarBorradorTitulo,
      texto: MENSAJES_CONFIRMAR_EDITOR.descartarBorradorTexto,
      textoConfirmar: this.mensajes.descartarBorrador,
    });
    if (confirmado) await this.ejecutar(() => this.paginasCliente.descartarBorrador(this.paginaId), this.mensajes.borradorDescartado);
  }

  protected async despublicar(): Promise<void> {
    const pagina = this.pagina();
    if (!pagina) return;
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_CONFIRMAR_PAGINA.despublicarTitulo(pagina.titulo),
      texto: MENSAJES_CONFIRMAR_PAGINA.despublicarTexto,
      textoConfirmar: this.mensajes.despublicar,
    });
    if (confirmado) await this.ejecutar(() => this.paginasCliente.despublicar(this.paginaId, pagina.version), this.mensajes.despublicada);
  }

  /** Tras un conflicto: se pierde lo local y se trae lo que guardó el otro usuario. */
  protected async recargar(): Promise<void> {
    this.limpiarErrores();
    try {
      this.mostrar(await this.paginasCliente.obtener(this.paginaId));
    } catch (error) {
      this.error.set(mensajeErrorPagina(aErrorCms(error)));
    }
  }

  private coloresMarca(): ColoresMarca {
    const { colorPrimario, colorSecundario } = this.marca();
    return { primario: colorPrimario, secundario: colorSecundario };
  }

  private async abrirPanelBloque(indice: number | null, bloque?: BloqueDelPanel): Promise<BloqueDelPanel | undefined> {
    const anclasOcupadas = this.borrador.anclasSalvo(indice);
    const referencia = this.panel.abrir<PanelBloqueComponent, DatosPanelBloque, BloqueDelPanel>(PanelBloqueComponent, {
      datos: { paginaId: this.paginaId, tiposDinamicos: this.tiposDinamicos(), imagenes: this.imagenes, anclasOcupadas, colores: this.coloresMarca(), bloque },
    });
    return firstValueFrom(referencia.afterClosed());
  }

  private async guardarBorrador(avisar: boolean): Promise<boolean> {
    this.datos.markAllAsTouched();
    if (this.procesando() || this.datos.invalid) return false;
    this.procesando.set(true);
    this.limpiarErrores();
    try {
      this.mostrar(await this.paginasCliente.guardarBorrador(this.paginaId, this.borrador.cargaGuardar()));
      if (avisar) this.avisos.toast('exito', this.mensajes.guardado);
      return true;
    } catch (error) {
      this.mostrarError(aErrorCms(error));
      return false;
    } finally {
      this.procesando.set(false);
    }
  }

  private async ejecutar(accion: () => Promise<PaginaDetalle>, textoExito: string): Promise<void> {
    if (this.procesando()) return;
    this.procesando.set(true);
    this.limpiarErrores();
    try {
      this.mostrar(await accion());
      this.avisos.toast('exito', textoExito);
    } catch (error) {
      this.mostrarError(aErrorCms(error));
    } finally {
      this.procesando.set(false);
    }
  }

  private mostrarError(error: ErrorCms): void {
    this.versionObsoleta.set(esConflictoDeVersion(error));
    if (error.codigo === CODIGOS_ERROR_PAGINA.bloqueInvalido && error.detalle.indice !== null) {
      this.marcarBloqueInvalido(error.detalle.indice, error.detalle.mensajeApi ?? error.message);
      return;
    }
    const conLimite = error.codigo === CODIGOS_ERROR_PAGINA.paginaDemasiadoGrande ? error.detalle.mensajeApi : null;
    this.error.set(conLimite ?? mensajeErrorPagina(error));
  }

  private marcarBloqueInvalido(indice: number, mensaje: string): void {
    const bloque = this.borrador.bloques()[indice];
    this.borrador.marcarError(indice, mensaje);
    const nombre = bloque ? presentacionDe(bloque.tipo, this.nombresDinamicos()).nombre : '';
    this.error.set(textoBloqueInvalido(indice + 1, nombre));
  }

  private limpiarErrores(): void {
    this.error.set(null);
    this.versionObsoleta.set(false);
  }

  private mostrar(pagina: PaginaDetalle): void {
    this.borrador.cargar(pagina);
    this.imagenes.cargar(pagina);
    this.reiniciarDatos();
  }

  private reiniciarDatos(): void {
    this.datos.reset({ titulo: this.borrador.titulo(), slug: this.borrador.slug() }, { emitEvent: false });
  }

  private ajustarCampos(slugFijo: boolean): void {
    if (!this.editable) {
      this.datos.disable({ emitEvent: false });
      return;
    }
    if (slugFijo) this.datos.controls.slug.disable({ emitEvent: false });
    else this.datos.controls.slug.enable({ emitEvent: false });
  }

  private async iniciar(): Promise<void> {
    try {
      const [pagina, sitios, tipos] = await Promise.all([
        this.paginasCliente.obtener(this.paginaId),
        this.paginasCliente.listarSitios(),
        this.paginasCliente.tiposBloque(),
      ]);
      const sitioPedido = this.ruta.snapshot.queryParamMap.get(CONSULTA_SITIO);
      this.sitio.set(sitios.find((sitio) => sitio.id === sitioPedido) ?? sitios[0] ?? null);
      this.tiposDinamicos.set(tipos.filter((tipo) => tipo.dinamico));
      this.mostrar(pagina);
    } catch (error) {
      this.errorCarga.set(mensajeErrorPagina(aErrorCms(error)));
    } finally {
      this.cargando.set(false);
    }
  }
}
