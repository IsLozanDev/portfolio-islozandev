import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AccionesFormularioComponent, AvisosService, mensajeDeValidacion, PanelLateralComponent } from '@vitrina/shared/ui';
import { map } from 'rxjs';
import { aErrorAdmin, CODIGO_ACTOR_SIN_ALCANCE, type ErrorAdmin } from '../../models/error-admin';
import { AYUDAS_SERIE, ETIQUETAS_GRUPO_SERIE, ETIQUETAS_REINICIO_SERIE, ETIQUETAS_TIPO_SERIE, MENSAJES_ALTA_SERIE } from '../../models/mensajes-series';
import {
  DIGITOS_COMPROBANTE,
  DIGITOS_POR_DEFECTO,
  REINICIOS_SERIE,
  TIPOS_COMPROBANTE,
  TIPOS_OTROS,
  type NuevaSerie,
  type ReinicioSerie,
  type TipoSerie,
} from '../../models/serie';
import type { Ubicacion } from '../../models/ubicacion';
import type { Unidad } from '../../models/unidad';
import { AltaSeriesService, type ResultadoAltaSeries, type ResultadoNota } from '../../services/alta-series.service';
import { OrganizacionCliente } from '../../services/organizacion.cliente';
import { UnidadesCliente } from '../../services/unidades.cliente';
import { errorDeCampo } from '../../utils/errores-alta-serie';
import { errorDeCodigo, errorDeDigitos, errorDeUltimoNumero, esComprobante, siguienteFormateado } from '../../utils/reglas-serie';

export interface DatosSerieFormulario {
  empresas: Ubicacion[];
  /** La del filtro de la lista; si no hay y la empresa es una sola, esa. */
  empresaId: string | null;
}

export type ResultadoSerieFormulario = 'creada';

/** Clave del error con texto propio: el de TR-RN-017 o el que devolvió el servidor para el campo. */
const CLAVE_MENSAJE = 'mensaje';
const TIPOS_CON_NOTAS: readonly TipoSerie[] = ['BOLETA', 'FACTURA'];
const ULTIMO_NUMERO_INICIAL = 0;
const REINICIO_INICIAL: ReinicioSerie = 'NUNCA';
/** Máximo de la API de org (spec 17a): todas las unidades activas de la empresa de una vez. */
const TAMANO_UNIDADES = 100;
const PRIMERA_PAGINA = 1;

const GRUPOS_DE_TIPOS = [
  { etiqueta: ETIQUETAS_GRUPO_SERIE.COMPROBANTES, tipos: TIPOS_COMPROBANTE },
  { etiqueta: ETIQUETAS_GRUPO_SERIE.OTROS, tipos: TIPOS_OTROS },
];

/** Contenido del panel «Nueva serie» (spec 60, TR-RF-035, TR-RN-017). */
@Component({
  selector: 'vit-serie-formulario',
  imports: [ReactiveFormsModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, AccionesFormularioComponent, PanelLateralComponent],
  templateUrl: './serie-formulario.component.html',
})
export class SerieFormularioComponent {
  private readonly referencia = inject<MatDialogRef<SerieFormularioComponent, ResultadoSerieFormulario>>(MatDialogRef);
  private readonly datos = inject<DatosSerieFormulario>(MAT_DIALOG_DATA);
  private readonly alta = inject(AltaSeriesService);
  private readonly organizacion = inject(OrganizacionCliente);
  private readonly unidadesCliente = inject(UnidadesCliente);
  private readonly avisos = inject(AvisosService);

  protected readonly mensajes = MENSAJES_ALTA_SERIE;
  protected readonly empresas = this.datos.empresas;
  protected readonly gruposDeTipos = GRUPOS_DE_TIPOS;
  protected readonly etiquetasTipo = ETIQUETAS_TIPO_SERIE;
  protected readonly reinicios = REINICIOS_SERIE;
  protected readonly etiquetasReinicio = ETIQUETAS_REINICIO_SERIE;

  protected readonly formulario = inject(NonNullableFormBuilder).group({
    empresaId: [empresaInicial(this.datos), Validators.required],
    tipo: [null as TipoSerie | null, Validators.required],
    serie: ['', [Validators.required, validarCodigo]],
    sucursalId: [null as string | null, validarSucursal],
    unidadId: [null as string | null],
    digitos: [DIGITOS_POR_DEFECTO, [Validators.required, validarDigitos]],
    reinicio: [REINICIO_INICIAL, Validators.required],
    ultimoNumero: [ULTIMO_NUMERO_INICIAL, [Validators.required, validarUltimoNumero]],
    crearNotas: [true],
  });

  private readonly valor = toSignal(this.formulario.valueChanges.pipe(map(() => this.formulario.getRawValue())), {
    initialValue: this.formulario.getRawValue(),
  });
  protected readonly invalido = toSignal(this.formulario.statusChanges.pipe(map(() => this.formulario.invalid)), { initialValue: this.formulario.invalid });
  protected readonly sucursales = signal<Ubicacion[]>([]);
  private readonly unidades = signal<Unidad[]>([]);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly esComprobante = computed(() => {
    const tipo = this.valor().tipo;
    return tipo !== null && esComprobante(tipo);
  });
  protected readonly conCasillaNotas = computed(() => TIPOS_CON_NOTAS.includes(this.valor().tipo as TipoSerie));
  protected readonly ayudaSerie = computed(() => ayudaDeSerie(this.valor().tipo));
  protected readonly etiquetaSucursal = computed(() => (this.esComprobante() ? MENSAJES_ALTA_SERIE.sucursal : MENSAJES_ALTA_SERIE.sucursalOpcional));
  protected readonly textoGuardar = computed(() =>
    this.conCasillaNotas() && this.valor().crearNotas ? MENSAJES_ALTA_SERIE.crearConNotas : MENSAJES_ALTA_SERIE.crearUna,
  );
  /** Solo las de la sucursal elegida, si hay una. */
  protected readonly unidadesVisibles = computed(() => {
    const sucursalId = this.valor().sucursalId;
    return this.unidades().filter((unidad) => !sucursalId || unidad.sucursalId === sucursalId);
  });
  protected readonly vistaPrevia = computed(() => {
    const { tipo, serie, digitos, ultimoNumero } = this.valor();
    if (!tipo || errorDeCodigo(tipo, serie) || errorDeDigitos(digitos) || errorDeUltimoNumero(ultimoNumero, digitos)) return null;
    return siguienteFormateado(serie, ultimoNumero, digitos);
  });

  constructor() {
    const { empresaId, tipo, sucursalId, unidadId, digitos, ultimoNumero } = this.formulario.controls;
    empresaId.valueChanges.pipe(takeUntilDestroyed()).subscribe((empresa) => this.elegirEmpresa(empresa));
    tipo.valueChanges.pipe(takeUntilDestroyed()).subscribe((elegido) => this.elegirTipo(elegido));
    sucursalId.valueChanges.pipe(takeUntilDestroyed()).subscribe((sucursal) => this.soltarUnidadDeOtraSucursal(sucursal));
    unidadId.valueChanges.pipe(takeUntilDestroyed()).subscribe((unidad) => this.tomarSucursalDeUnidad(unidad));
    digitos.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => ultimoNumero.updateValueAndValidity());
    void this.cargarUbicaciones(empresaId.value);
  }

  protected mensajeDe(control: AbstractControl): string | null {
    const errores = control.errors;
    return (errores?.[CLAVE_MENSAJE] as string | undefined) ?? mensajeDeValidacion(errores);
  }

  protected aMayusculas(): void {
    const control = this.formulario.controls.serie;
    const enMayusculas = control.value.toUpperCase();
    if (enMayusculas !== control.value) control.setValue(enMayusculas);
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  protected async guardar(): Promise<void> {
    if (this.guardando() || this.formulario.invalid) return;
    const nueva = this.nuevaSerie();
    this.guardando.set(true);
    this.error.set(null);
    try {
      const resultado = await this.alta.crear(nueva, this.conCasillaNotas() && this.formulario.controls.crearNotas.value);
      this.referencia.close('creada');
      this.avisarCreacion(resultado);
    } catch (error) {
      this.mostrarError(aErrorAdmin(error), nueva);
    } finally {
      this.guardando.set(false);
    }
  }

  private elegirEmpresa(empresaId: string | null): void {
    this.formulario.patchValue({ sucursalId: null, unidadId: null });
    void this.cargarUbicaciones(empresaId);
  }

  /** Comprobantes: 8 dígitos fijos, sucursal obligatoria y sin unidad. El error del código se ve al cambiar el tipo. */
  private elegirTipo(tipo: TipoSerie | null): void {
    const { digitos, serie, sucursalId, unidadId } = this.formulario.controls;
    if (tipo && esComprobante(tipo)) {
      digitos.setValue(DIGITOS_COMPROBANTE);
      digitos.disable();
      unidadId.setValue(null);
    } else {
      digitos.enable();
    }
    serie.updateValueAndValidity();
    if (serie.value) serie.markAsTouched();
    sucursalId.updateValueAndValidity();
  }

  private soltarUnidadDeOtraSucursal(sucursalId: string | null): void {
    const unidad = this.unidadDe(this.formulario.controls.unidadId.value);
    if (sucursalId && unidad && unidad.sucursalId !== sucursalId) this.formulario.controls.unidadId.setValue(null);
  }

  private tomarSucursalDeUnidad(unidadId: string | null): void {
    const unidad = this.unidadDe(unidadId);
    if (unidad?.sucursalId && unidad.sucursalId !== this.formulario.controls.sucursalId.value) {
      this.formulario.controls.sucursalId.setValue(unidad.sucursalId);
    }
  }

  private unidadDe(unidadId: string | null): Unidad | undefined {
    return this.unidades().find((unidad) => unidad.id === unidadId);
  }

  private async cargarUbicaciones(empresaId: string | null): Promise<void> {
    this.sucursales.set([]);
    this.unidades.set([]);
    if (!empresaId) return;
    try {
      const [sucursales, unidades] = await Promise.all([
        this.organizacion.sucursales(empresaId),
        this.unidadesCliente.listar({ empresaId, activo: true, pagina: PRIMERA_PAGINA, tamano: TAMANO_UNIDADES }),
      ]);
      if (this.formulario.controls.empresaId.value !== empresaId) return;
      this.sucursales.set(sucursales);
      this.unidades.set(unidades.items);
    } catch (error) {
      this.error.set(aErrorAdmin(error).message);
    }
  }

  private nuevaSerie(): NuevaSerie {
    const { empresaId, tipo, serie, sucursalId, unidadId, digitos, reinicio, ultimoNumero } = this.formulario.getRawValue();
    return {
      empresaId: empresaId as string,
      tipo: tipo as TipoSerie,
      serie,
      sucursalId,
      unidadId: this.esComprobante() ? null : unidadId,
      digitos,
      reinicio,
      ultimoNumero,
    };
  }

  /** Un error de campo va bajo el campo; el 403 va en un aviso; el resto, arriba del panel. El panel sigue abierto. */
  private mostrarError(error: ErrorAdmin, nueva: NuevaSerie): void {
    const deCampo = errorDeCampo(error, nueva);
    if (deCampo) {
      const control = this.formulario.controls[deCampo.campo];
      control.setErrors({ [CLAVE_MENSAJE]: deCampo.mensaje });
      control.markAsTouched();
      return;
    }
    if (error.codigo === CODIGO_ACTOR_SIN_ALCANCE) {
      this.avisos.toast('error', error.message);
      return;
    }
    this.error.set(error.message);
  }

  private avisarCreacion({ principal, notas }: ResultadoAltaSeries): void {
    const codigo = principal.serie;
    if (notas.length === 0) {
      this.avisos.toast('exito', MENSAJES_ALTA_SERIE.creada(codigo));
      return;
    }
    const lineas = [lineaResumen(principal.tipo, codigo, MENSAJES_ALTA_SERIE.notaCreada), ...notas.map((nota) => lineaResumen(nota.tipo, codigo, textoDeNota(nota)))];
    const texto = lineas.join(MENSAJES_ALTA_SERIE.separadorResumen);
    if (notas.some((nota) => nota.estado === 'error')) void this.avisos.advertencia(MENSAJES_ALTA_SERIE.conAvisos(codigo), texto);
    else void this.avisos.exito(MENSAJES_ALTA_SERIE.creada(codigo), texto);
  }
}

function empresaInicial({ empresaId, empresas }: DatosSerieFormulario): string | null {
  if (empresaId) return empresaId;
  return empresas.length === 1 ? empresas[0].id : null;
}

function ayudaDeSerie(tipo: TipoSerie | null): string {
  if (tipo === 'FACTURA' || tipo === 'BOLETA') return AYUDAS_SERIE[tipo];
  return tipo && esComprobante(tipo) ? AYUDAS_SERIE.notas : AYUDAS_SERIE.otros;
}

function tipoDe(control: AbstractControl): TipoSerie | null {
  return (control.parent?.get('tipo')?.value as TipoSerie | null | undefined) ?? null;
}

function conMensaje(mensaje: string | null): ValidationErrors | null {
  return mensaje ? { [CLAVE_MENSAJE]: mensaje } : null;
}

const validarCodigo: ValidatorFn = (control) => {
  const tipo = tipoDe(control);
  if (!tipo || !control.value) return null;
  return conMensaje(errorDeCodigo(tipo, control.value as string));
};

const validarSucursal: ValidatorFn = (control) => {
  const tipo = tipoDe(control);
  return tipo && esComprobante(tipo) && !control.value ? { required: true } : null;
};

const validarDigitos: ValidatorFn = (control) => conMensaje(errorDeDigitos(Number(control.value)));

const validarUltimoNumero: ValidatorFn = (control) => {
  const digitos = Number(control.parent?.get('digitos')?.value ?? DIGITOS_POR_DEFECTO);
  return conMensaje(errorDeUltimoNumero(Number(control.value), digitos));
};

function lineaResumen(tipo: TipoSerie, codigo: string, resultado: string): string {
  return MENSAJES_ALTA_SERIE.lineaResumen(ETIQUETAS_TIPO_SERIE[tipo], codigo, resultado);
}

function textoDeNota(nota: ResultadoNota): string {
  if (nota.estado === 'creada') return MENSAJES_ALTA_SERIE.notaCreada;
  if (nota.estado === 'ya-existia') return MENSAJES_ALTA_SERIE.notaYaExistia;
  return nota.mensaje;
}
