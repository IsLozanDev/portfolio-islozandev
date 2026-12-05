export interface PlazoBaja {
  /** `plat.fe.plazo_baja_dias` de la empresa, en el tenant del contexto. */
  dias(empresaId: string): Promise<number>;
}
