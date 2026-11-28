import type { FilaDetalleSerieRespuesta, FilaSerieRespuesta } from '../lib/models/serie';
import { API_URL } from './http-de-prueba';

export const URL_SERIES = `${API_URL}/seq/series`;
export const URL_EMPRESAS = `${API_URL}/org/empresas`;
export const urlSucursalesDe = (empresaId: string) => `${URL_EMPRESAS}/${empresaId}/sucursales`;

export const EMPRESA_SABORES = { id: 'e-sabores', razon_social: 'Sabores SAC' };
export const EMPRESA_ANDINA = { id: 'e-andina', razon_social: 'Andina EIRL' };
export const SUCURSAL_CAYMA = { id: 's-cayma', nombre: 'Cayma' };
export const SUCURSAL_YANAHUARA = { id: 's-yanahuara', nombre: 'Yanahuara' };

export const filaSerie = (cambios: Partial<FilaSerieRespuesta> = {}): FilaSerieRespuesta => ({
  id: 'serie-b002',
  empresa_id: EMPRESA_SABORES.id,
  empresa_nombre: EMPRESA_SABORES.razon_social,
  sucursal_id: SUCURSAL_CAYMA.id,
  sucursal_nombre: SUCURSAL_CAYMA.nombre,
  unidad_id: null,
  unidad_nombre: null,
  tipo: 'BOLETA',
  serie: 'B002',
  digitos: 8,
  reinicio: 'NUNCA',
  ultimo_numero: 124,
  periodo: null,
  activa: true,
  siguiente_formateado: 'B002-00000125',
  ...cambios,
});

export const filaDetalleSerie = (cambios: Partial<FilaDetalleSerieRespuesta> = {}): FilaDetalleSerieRespuesta => ({
  ...filaSerie(),
  creado_por: 'u-ana',
  creado_en: '2026-11-27T15:00:00.000Z',
  modificado_por: 'u-ana',
  modificado_en: '2026-11-27T15:00:00.000Z',
  ...cambios,
});

export const F001 = filaSerie({ id: 'serie-f001', tipo: 'FACTURA', serie: 'F001', ultimo_numero: 80, siguiente_formateado: 'F001-00000081' });
export const TICKET_A = filaSerie({
  id: 'serie-a',
  unidad_id: 'u-caja',
  unidad_nombre: 'CAJA1 · Caja 1',
  tipo: 'TICKET',
  serie: 'A',
  digitos: 3,
  reinicio: 'DIARIO',
  ultimo_numero: 342,
  periodo: '2026-11-28',
  activa: false,
  siguiente_formateado: 'A-343',
});
export const KARDEX_DE_EMPRESA = filaSerie({
  id: 'serie-k',
  sucursal_id: null,
  sucursal_nombre: null,
  tipo: 'KARDEX',
  serie: 'K',
  digitos: 6,
  ultimo_numero: 0,
  siguiente_formateado: 'K-000001',
});
