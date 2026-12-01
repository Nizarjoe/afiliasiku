import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from "jose";

const pair = generateKeyPair("RS256", { extractable: true });
let installed = false;
let cachedJwk: JWK | undefined;

export async function testJwk(): Promise<JWK> {
  if (cachedJwk) return cachedJwk;
  const { publicKey } = await pair;
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-key";
  jwk.alg = "RS256";
  jwk.use = "sig";
  cachedJwk = jwk;
  return jwk;
}

export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export async function installJwks(): Promise<void> {
  if (installed) return;
  installed = true;
  const jwk = await testJwk();
  const previous = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = requestUrl(input);
    if (url.startsWith("https://test.cloudflareaccess.com/cdn-cgi/access/certs")) {
      return Response.json({ keys: [jwk] });
    }
    return previous(input, init);
  };
}

export async function signToken(overrides: {
  aud?: string;
  iss?: string;
  email?: string;
  exp?: number;
  nbf?: number;
  kid?: string;
} = {}): Promise<string> {
  const { privateKey } = await pair;
  const now = Math.floor(Date.now() / 1000);
  const token = new SignJWT({ email: overrides.email ?? "owner@example.com" })
    .setProtectedHeader({ alg: "RS256", kid: overrides.kid ?? "test-key", typ: "JWT" })
    .setIssuer(overrides.iss ?? "https://test.cloudflareaccess.com")
    .setAudience(overrides.aud ?? "policy-aud-test")
    .setSubject("owner-sub")
    .setJti(crypto.randomUUID())
    .setIssuedAt(now)
    .setNotBefore(overrides.nbf ?? now - 30)
    .setExpirationTime(overrides.exp ?? now + 600);
  return token.sign(privateKey as CryptoKey);
}
