import { ApiProperty } from '@nestjs/swagger';
import type { LugarEncontrado } from '../application/ports/geocodificador.js';

export class BuscarUbicacionDto {
  @ApiProperty({ example: 'Av. La Mar 1234, Miraflores', minLength: 5, maxLength: 200, description: 'Se recorta antes de validar el largo' })
  direccion!: string;
}

export class LugarEncontradoDto {
  @ApiProperty({ example: '1234, Avenida La Mar, Miraflores, Lima, Perú' })
  nombre!: string;

  @ApiProperty({ example: -12.116583, description: '6 decimales' })
  latitud!: number;

  @ApiProperty({ example: -77.043215, description: '6 decimales' })
  longitud!: number;
}

export class ResultadoBusquedaUbicacionDto {
  @ApiProperty({ type: [LugarEncontradoDto], description: 'Hasta 5; vacía si no hubo coincidencias' })
  resultados!: LugarEncontradoDto[];
}

export const resultadoBusquedaUbicacionDto = (lugares: LugarEncontrado[]): ResultadoBusquedaUbicacionDto => ({
  resultados: lugares.map(({ nombre, latitud, longitud }) => ({ nombre, latitud, longitud })),
});
