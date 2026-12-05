export interface HoraResumen {
  /** `plat.fe.resumen_hora` (`HH:mm` de Lima) de la empresa, en el tenant del contexto. */
  de(empresaId: string): Promise<string>;
}
