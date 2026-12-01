# ADR 0003: Auth via Cloudflare Access

Date: 2026-12-01

## Decision

`requireAccess()` reads `Cf-Access-Jwt-Assertion` and verifies it with `jose` `createRemoteJWKSet` against `ACCESS_JWKS_URL`. It checks `iss` (`TEAM_DOMAIN`), `aud` (`POLICY_AUD`), `exp`, `nbf`, and `email` equal to the owner email (env, or the `owner_email` setting after a step-up change). Missing or invalid tokens return 401 for every `/api/admin/*` route.

There is no password, passkey, or session table. Non-GET admin requests must send `Origin` equal to `ALLOWED_ORIGIN`.

TOTP (RFC 6238, HMAC-SHA1, 30s, 6 digits) is only a step-up. The secret is stored as AES-256-GCM. A code for a step less than or equal to `last_step` is a replay. A successful confirm is bound to the JWT `jti` for 5 minutes. Disconnect, rule changes, backup download, key rotation, and owner-email change require that confirm.

Local tests sign tokens with a throwaway RSA key and serve that public JWK from a mocked JWKS URL. The mock is not the production team certs.

## Why

Access sits in front of admin routes, and Static Assets do not pass `ctx.access` through, so the Worker verifies the JWT itself.

## Consequences

Enrollment uses `SETUP_TOKEN` once. A wrong setup token is 403, not 401, so the 401 tests stay about the Access JWT. Real Google / OTP login and the Access cookie on an OAuth redirect are C9.
