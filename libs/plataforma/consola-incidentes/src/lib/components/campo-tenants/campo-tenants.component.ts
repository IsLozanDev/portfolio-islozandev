import { Component, DestroyRef, ElementRef, inject, input, signal, viewChild, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, type ValidationErrors } from '@angular/forms';
import { MatAutocompleteModule, type MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { debounceTime, distinctUntilChanged, filter, map } from 'rxjs';
import { MENSAJES_ACCIONES_INCIDENTE, MENSAJES_VALIDACION_INCIDENTE } from '../../models/mensajes-incidentes';
import type { TenantElegible } from '../../models/tenant-elegible';
import { TenantsIncidenteCliente } from '../../services/tenants-incidente.cliente';
import { mensajeDeError } from '../../utils/formulario-incidente';

const ESPERA_BUSQUEDA_MS = 300;
const LARGO_MINIMO_BUSQUEDA = 2;

/** Tenants afectados: autocompletado múltiple que busca en la lista de ORG (spec 17a) y los muestra como chips. */
@Component({
  selector: 'vit-campo-tenants',
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule],
  templateUrl: './campo-tenants.component.html',
  host: { class: 'block' },
})
export class CampoTenantsComponent implements OnInit {
  private readonly tenants = inject(TenantsIncidenteCliente);
  private readonly destruccion = inject(DestroyRef);

  readonly control = input.required<FormControl<TenantElegible[]>>();

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  /** Al elegir una opción, el autocompletado escribe el tenant en este control: solo los textos se buscan. */
  protected readonly busqueda = new FormControl<string | TenantElegible>('', { nonNullable: true });
  private readonly entrada = viewChild.required<ElementRef<HTMLInputElement>>('entrada');
  protected readonly opciones = signal<TenantElegible[]>([]);
  protected readonly buscado = signal(false);

  ngOnInit(): void {
    this.busqueda.valueChanges
      .pipe(
        filter((valor): valor is string => typeof valor === 'string'),
        map((texto) => texto.trim()),
        filter((texto) => texto.length >= LARGO_MINIMO_BUSQUEDA),
        debounceTime(ESPERA_BUSQUEDA_MS),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destruccion),
      )
      .subscribe((texto) => void this.buscar(texto));
  }

  /** Vacío no es «obligatorio» a secas: hay que elegir de la lista. */
  protected mensajeDeError(errores: ValidationErrors | null): string | null {
    return errores?.['required'] ? MENSAJES_VALIDACION_INCIDENTE.sinTenants : mensajeDeError(errores);
  }

  protected elegir(evento: MatAutocompleteSelectedEvent): void {
    const tenant = evento.option.value as TenantElegible;
    const elegidos = this.control().value;
    if (!elegidos.some((elegido) => elegido.id === tenant.id)) this.cambiar([...elegidos, tenant]);
    this.busqueda.setValue('', { emitEvent: false });
    this.entrada().nativeElement.value = '';
    this.opciones.set([]);
    this.buscado.set(false);
  }

  protected quitar(tenant: TenantElegible): void {
    this.cambiar(this.control().value.filter((elegido) => elegido.id !== tenant.id));
  }

  private cambiar(elegidos: TenantElegible[]): void {
    this.control().setValue(elegidos);
    this.control().markAsTouched();
  }

  private async buscar(texto: string): Promise<void> {
    const elegidos = new Set(this.control().value.map((tenant) => tenant.id));
    const encontrados = await this.tenants.buscar(texto).catch(() => []);
    this.opciones.set(encontrados.filter((tenant) => !elegidos.has(tenant.id)));
    this.buscado.set(true);
  }
}
