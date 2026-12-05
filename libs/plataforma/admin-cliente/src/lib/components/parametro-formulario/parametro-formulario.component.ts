import { Component, computed, effect, inject, input, output, signal, type OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, type AbstractControl, type ValidatorFn } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, mensajeDeValidacion } from '@vitrina/shared/ui';
import { map } from 'rxjs';
import { aErrorAdmin, CODIGO_ACTOR_SIN_ALCANCE, CODIGO_NO_ENCONTRADO, type ErrorAdmin } from '../../models/error-admin';
import { ETIQUETAS_NIVEL_PARAMETRO, MENSAJES_FORMULARIO_PARAMETRO, MENSAJES_RESTABLECER_PARAMETRO } from '../../models/mensajes-parametros';
import type { AlcanceParametro, AmbitoNivel, DefinicionParametro, NivelParametro, ValorEfectivo } from '../../models/parametro';
import type { Ubicacion } from '../../models/ubicacion';
import { OrganizacionCliente } from '../../services/organizacion.cliente';
import { ParametrosCliente } from '../../services/parametros.cliente';
import { nombreDeEntidad } from '../../services/restablecer-parametro.service';
import { leerValor, nivelesPermitidos, restriccionesLegibles, valorEditable } from '../../utils/valor-parametro';

/** Sucursal activa de cualquier empresa del tenant, con su empresa como texto secundario. */
export interface SucursalDeEmpresa extends Ubicacion {
  empresaNombre: string;
}

/** Clave del error con texto propio: el de `leerValor` o el que devolvió el servidor para el campo. */
const CLAVE_MENSAJE = 'mensaje';
const NIVEL_SIN_ENTIDAD: AlcanceParametro = 'TENANT';
const CODIGO_VALOR_INVALIDO = 'VALOR_INVALIDO';
const CODIGOS_DE_NIVEL: readonly string[] = ['ALCANCE_NO_PERMITIDO', 'AMBITO_INVALIDO'];
/** El parámetro dejó de admitir valores: el panel recarga y queda sin formulario. */
const CODIGOS_YA_NO_SE_FIJA: readonly string[] = ['PARAMETRO_OBSOLETO', 'PARAMETRO_NO_EDITABLE'];
const FILAS_JSON = 6;

const validarEmpresa = requeridoEnAlcance('EMPRESA');
const validarSucursal = requeridoEnAlcance('SUCURSAL');

/** Formulario «Fijar un valor» del panel de un parámetro (spec 61, TR-RF-031, TR-CA-080 a TR-CA-082). */
@Component({
  selector: 'vit-parametro-formulario',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule],
  templateUrl: './parametro-formulario.component.html',
})
export class ParametroFormularioComponent implements OnInit {
  private readonly parametros = inject(ParametrosCliente);
  private readonly organizacion = inject(OrganizacionCliente);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);

  readonly definicion = input.required<DefinicionParametro>();
  readonly niveles = input.required<readonly NivelParametro[]>();
  /** El de la sucursal de la sesión: valor inicial cuando el nivel elegido aún no tiene uno. */
  readonly efectivo = input.required<ValorEfectivo>();
  /** El valor cambió: el panel y la lista recargan. */
  readonly guardado = output<void>();
  /** La API ya no admite fijar este parámetro: el panel recarga. */
  readonly rechazado = output<void>();
  /** El valor configurado que el formulario tiene cargado, o `null`: el panel resalta su fila. */
  readonly nivelEnEdicion = output<NivelParametro | null>();

  protected readonly mensajes = MENSAJES_FORMULARIO_PARAMETRO;
  protected readonly etiquetasNivel = ETIQUETAS_NIVEL_PARAMETRO;
  protected readonly filasJson = FILAS_JSON;

  protected readonly formulario = inject(NonNullableFormBuilder).group({
    alcance: [NIVEL_SIN_ENTIDAD],
    empresaId: [null as string | null, validarEmpresa],
    sucursalId: [null as string | null, validarSucursal],
    valor: ['' as string | boolean],
  });

  private readonly valores = toSignal(this.formulario.valueChanges.pipe(map(() => this.formulario.getRawValue())), {
    initialValue: this.formulario.getRawValue(),
  });
  protected readonly invalido = toSignal(this.formulario.statusChanges.pipe(map(() => this.formulario.invalid)), { initialValue: this.formulario.invalid });
  protected readonly empresas = signal<Ubicacion[]>([]);
  protected readonly sucursales = signal<SucursalDeEmpresa[]>([]);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly nivelesPermitidos = computed(() => nivelesPermitidos(this.definicion().alcanceMaximo));
  protected readonly restricciones = computed(() => restriccionesLegibles(this.definicion().tipo, this.definicion().esquema));
  private readonly ambito = computed<AmbitoNivel>(() => {
    const { alcance, empresaId, sucursalId } = this.valores();
    return { alcance, empresaId: alcance === 'EMPRESA' ? empresaId : null, sucursalId: alcance === 'SUCURSAL' ? sucursalId : null };
  });
  /** El valor ya configurado en el nivel y la entidad elegidos, si lo hay: es el que se está editando. */
  readonly nivelElegido = computed(() => this.niveles().find((nivel) => !nivel.fueraDeAlcance && esElMismoAmbito(nivel, this.ambito())) ?? null);
  protected readonly titulo = computed(() => {
    const nivel = this.nivelElegido();
    return nivel ? MENSAJES_FORMULARIO_PARAMETRO.editarValorDe(nombreDeEntidad(nivel)) : MENSAJES_FORMULARIO_PARAMETRO.fijar;
  });

  constructor() {
    effect(() => this.nivelEnEdicion.emit(this.nivelElegido()));
  }

  ngOnInit(): void {
    this.formulario.controls.valor.addValidators((control) => this.errorDeValor(control));
    this.limpiar();
    if (this.nivelesPermitidos().length > 1) void this.cargarUbicaciones();
  }

  /** «Editar» en una fila del panel: llena nivel, entidad y valor con esa fila. */
  editar(nivel: NivelParametro): void {
    this.formulario.patchValue({ alcance: nivel.alcance, empresaId: nivel.empresaId, sucursalId: nivel.sucursalId });
    this.ponerValorInicial();
  }

  protected elegirNivel(): void {
    const alcance = this.formulario.controls.alcance.value;
    this.formulario.patchValue({
      empresaId: alcance === 'EMPRESA' ? this.empresaDeSesion() : null,
      sucursalId: alcance === 'SUCURSAL' ? this.sucursalDeSesion() : null,
    });
    this.ponerValorInicial();
  }

  protected elegirEntidad(): void {
    this.ponerValorInicial();
  }

  /** Vuelve al estado inicial: el nivel más específico permitido, con la entidad de la sesión. */
  protected limpiar(): void {
    this.formulario.controls.alcance.reset(this.nivelesPermitidos().at(-1) ?? NIVEL_SIN_ENTIDAD);
    this.elegirNivel();
    this.formulario.markAsUntouched();
  }

  protected mensajeDe(control: AbstractControl): string | null {
    const errores = control.errors;
    return (errores?.[CLAVE_MENSAJE] as string | undefined) ?? mensajeDeValidacion(errores);
  }

  protected async guardar(): Promise<void> {
    const leido = leerValor(this.definicion().tipo, this.formulario.controls.valor.value);
    if (this.guardando() || this.formulario.invalid || !leido.valido) {
      this.formulario.markAllAsTouched();
      return;
    }
    const entidad = this.entidadElegida();
    this.guardando.set(true);
    try {
      const { cambiado } = await this.parametros.fijar(this.definicion().codigo, { ...this.ambito(), valor: leido.valor });
      this.avisarGuardado(cambiado, entidad);
    } catch (error) {
      this.mostrarError(aErrorAdmin(error));
    } finally {
      this.guardando.set(false);
    }
  }

  private avisarGuardado(cambiado: boolean, entidad: string): void {
    if (!cambiado) {
      this.avisos.toast('info', MENSAJES_FORMULARIO_PARAMETRO.sinCambios);
      return;
    }
    this.avisos.toast('exito', MENSAJES_FORMULARIO_PARAMETRO.guardadoEn(entidad));
    this.guardado.emit();
  }

  /** Un error de campo va bajo el campo; el resto, en un aviso. El formulario conserva lo escrito. */
  private mostrarError(error: ErrorAdmin): void {
    const { alcance, valor } = this.formulario.controls;
    if (error.codigo === CODIGO_VALOR_INVALIDO) return marcarError(valor, error.message);
    if (CODIGOS_DE_NIVEL.includes(error.codigo)) return marcarError(alcance, error.message);
    this.avisos.toast('error', error.codigo === CODIGO_ACTOR_SIN_ALCANCE ? MENSAJES_RESTABLECER_PARAMETRO.sinAlcance : error.message);
    if (CODIGOS_YA_NO_SE_FIJA.includes(error.codigo)) this.rechazado.emit();
    if (error.codigo === CODIGO_NO_ENCONTRADO) void this.cargarUbicaciones();
  }

  /** Si el nivel y la entidad elegidos ya tienen valor, ese; si no, el efectivo. */
  private ponerValorInicial(): void {
    const { tipo } = this.definicion();
    const valor = this.nivelElegido()?.valor ?? this.efectivo().valor;
    this.formulario.controls.valor.reset(valorEditable(tipo, valor));
    this.formulario.controls.empresaId.updateValueAndValidity();
    this.formulario.controls.sucursalId.updateValueAndValidity();
  }

  private errorDeValor(control: AbstractControl): Record<string, string> | null {
    const leido = leerValor(this.definicion().tipo, control.value);
    return leido.valido ? null : { [CLAVE_MENSAJE]: leido.error };
  }

  private entidadElegida(): string {
    const { alcance, empresaId, sucursalId } = this.ambito();
    if (alcance === 'EMPRESA') return this.empresas().find((empresa) => empresa.id === empresaId)?.nombre ?? ETIQUETAS_NIVEL_PARAMETRO.EMPRESA;
    if (alcance === 'SUCURSAL') return this.sucursales().find((sucursal) => sucursal.id === sucursalId)?.nombre ?? ETIQUETAS_NIVEL_PARAMETRO.SUCURSAL;
    return nombreDeEntidad({ entidadNombre: null });
  }

  private sucursalDeSesion(): string | null {
    return this.sesion.contexto()?.sucursalActual ?? null;
  }

  private empresaDeSesion(): string | null {
    const contexto = this.sesion.contexto();
    return (contexto?.sucursales ?? []).find((sucursal) => sucursal.id === contexto?.sucursalActual)?.empresaId ?? null;
  }

  /** Las sucursales de todas las empresas: el alcance del actor lo valida el servidor (403 `ACTOR_SIN_ALCANCE`). */
  private async cargarUbicaciones(): Promise<void> {
    this.error.set(null);
    try {
      const empresas = await this.organizacion.empresas();
      const sucursalesPorEmpresa = await Promise.all(empresas.map((empresa) => this.sucursalesDe(empresa)));
      this.empresas.set(empresas);
      this.sucursales.set(sucursalesPorEmpresa.flat());
    } catch (error) {
      this.error.set(aErrorAdmin(error).message);
    }
  }

  private async sucursalesDe(empresa: Ubicacion): Promise<SucursalDeEmpresa[]> {
    const sucursales = await this.organizacion.sucursales(empresa.id);
    return sucursales.map((sucursal) => ({ ...sucursal, empresaNombre: empresa.nombre }));
  }
}

/** La entidad solo es obligatoria cuando el nivel elegido es el suyo. */
function requeridoEnAlcance(alcance: AlcanceParametro): ValidatorFn {
  return (control) => (alcanceDe(control) === alcance && !control.value ? { required: true } : null);
}

function alcanceDe(control: AbstractControl): AlcanceParametro | null {
  return (control.parent?.get('alcance')?.value as AlcanceParametro | undefined) ?? null;
}

function esElMismoAmbito(nivel: NivelParametro, ambito: AmbitoNivel): boolean {
  if (nivel.alcance !== ambito.alcance) return false;
  if (nivel.alcance === 'EMPRESA') return nivel.empresaId === ambito.empresaId;
  if (nivel.alcance === 'SUCURSAL') return nivel.sucursalId === ambito.sucursalId;
  return true;
}

function marcarError(control: AbstractControl, mensaje: string): void {
  control.setErrors({ [CLAVE_MENSAJE]: mensaje });
  control.markAsTouched();
}
