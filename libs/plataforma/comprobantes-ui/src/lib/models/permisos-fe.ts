export const PERMISOS_FE_UI = {
  consultar: 'plat.fe.consultar',
  /** Sensible: exige aal2. */
  configurar: 'plat.fe.configurar',
  /** Para listar los proveedores de `PROVEEDOR_FE` (spec 62). */
  catalogoLeer: 'plat.catalogo.leer',
  /** Monitor de comprobantes (spec 57): lista, detalle y descarga de XML y CDR. */
  monitorear: 'plat.fe.monitorear',
  reenviar: 'plat.fe.reenviar',
  /** Sensible: exige aal2. */
  exportar: 'plat.fe.exportar',
  /** Representación impresa (spec 53). */
  pdf: 'plat.fe.pdf',
  /** Sensible: exige aal2 (spec 55). */
  baja: 'plat.fe.baja',
  /** Sensible: exige aal2 (spec 58b). */
  notaCredito: 'plat.fe.nota_credito',
  /** Sensible: exige aal2 (spec 119). */
  registroVentas: 'plat.fe.registro_ventas',
} as const;
