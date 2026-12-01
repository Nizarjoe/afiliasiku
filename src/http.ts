export type AccessClaims = { email: string; sub: string; jti: string };

export type AppEnv = {
  Bindings: Env;
  Variables: { access: AccessClaims };
};
