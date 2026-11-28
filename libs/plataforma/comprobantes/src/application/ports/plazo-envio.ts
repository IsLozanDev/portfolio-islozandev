export interface PlazoEnvio {
  /** `plat.fe.plazo_envio_dias` de la empresa, en el tenant del contexto. */
  dias(empresaId: string): Promise<number>;
}
