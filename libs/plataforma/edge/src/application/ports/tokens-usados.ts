/** Falla si Redis no responde. */
export interface TokensUsados {
  /** `false` si ese `jti` ya se había usado. */
  usar(jti: string): Promise<boolean>;
}
