/** Cifra lo que se guarda en disco. En Windows, con DPAPI; es un puerto porque el CI corre en Linux. */
export interface Protector {
  cifrar(texto: string): Promise<string>;
  descifrar(cifrado: string): Promise<string>;
}
