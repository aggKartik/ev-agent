# Tesla Fleet API — Integration Research

This document captures how `ev-agent` integrates with Tesla's Fleet API using a
**partner-level developer application** to let any Tesla owner connect their
account during onboarding. It is the spec that the scaffold PR in this branch
implements (Clerk userId ↔ encrypted Tesla tokens ↔ Fleet API client).

Primary sources:

- [What is Fleet API?](https://developer.tesla.com/docs/fleet-api/getting-started/what-is-fleet-api)
- [Authentication overview & scopes](https://developer.tesla.com/docs/fleet-api/authentication/overview)
- [Third-Party Tokens](https://developer.tesla.com/docs/fleet-api/authentication/third-party-tokens)
- [Partner Tokens](https://developer.tesla.com/docs/fleet-api/authentication/partner-tokens)
- [Partner Endpoints](https://developer.tesla.com/docs/fleet-api/endpoints/partner-endpoints)
- [Best Practices](https://developer.tesla.com/docs/tesla-fleet-api/best-practices)
- [Regions / base URLs](https://developer.tesla.com/docs/fleet-api/getting-started/regions-countries#base-urls-by-region)

## 1. OAuth flow

We use the **authorization-code** grant documented in Third-Party Tokens. The
app is a confidential client (server holds `client_secret`), but we also send
standard PKCE `code_challenge` / `code_verifier` as defence-in-depth against
redirect-URI hijack + credential compromise. Tesla accepts the PKCE extension
parameters without complaint.

```
┌────────┐                                  ┌───────────────────────────┐
│Browser │                                  │ Tesla (auth.tesla.com)    │
└───┬────┘                                  └───────────┬───────────────┘
    │                                                   │
    │  1. click "Connect Tesla"                         │
    │  GET /api/oauth/tesla/connect (Clerk-protected)   │
    │  server: generate state + PKCE verifier           │
    │  server: sign + drop HttpOnly cookie              │
    │                                                   │
    │  2. 302 → auth.tesla.com/oauth2/v3/authorize      │
    │──────────────────────────────────────────────────>│
    │     response_type=code                            │
    │     client_id=$TESLA_CLIENT_ID                    │
    │     redirect_uri=$OAUTH_BASE_URL/api/oauth/tesla/callback │
    │     scope=openid offline_access vehicle_device_data│
    │     state=$STATE                                  │
    │     code_challenge=$CHAL code_challenge_method=S256│
    │                                                   │
    │  3. user authenticates + consents                 │
    │<──────────────────────────────────────────────────│
    │     302 → $OAUTH_BASE_URL/api/oauth/tesla/callback?code=&state= │
    │                                                   │
    │  4. GET /api/oauth/tesla/callback (Clerk-protected)  │
    │     server: verify signed cookie, state match,    │
    │             clerkUserId match                     │
    │                                                   │
┌───┴────┐         5. POST token exchange     ┌─────────┴──────────────┐
│Server  │────────────────────────────────────▶│fleet-auth.prd.vn.cloud │
│        │   grant_type=authorization_code     │.tesla.com/oauth2/v3/   │
│        │   client_id/secret, code, code_     │token                   │
│        │   verifier, audience, redirect_uri  │                        │
│        │<────────────────────────────────────│ access_token +         │
│        │   {access_token, refresh_token,     │ refresh_token + scope  │
│        │    expires_in, scope, id_token}     │ + expires_in           │
└───┬────┘                                    └────────────────────────┘
    │  6. encrypt(access) + encrypt(refresh) under AES-256-GCM
    │     upsert oauth_accounts row keyed by (provider='tesla', clerkUserId)
    │
    │  7. 302 → /onboarding?connected=tesla
    │          (UI renders "Connected" pill, vehicle picker, next)
```

### Endpoints used

| Step                     | URL                                                                   |
| ------------------------ | --------------------------------------------------------------------- |
| User authorize           | `https://auth.tesla.com/oauth2/v3/authorize`                          |
| Token exchange / refresh | `https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token`           |
| Fleet API (NA)           | `https://fleet-api.prd.na.vn.cloud.tesla.com`                         |
| Fleet API (EU)           | `https://fleet-api.prd.eu.vn.cloud.tesla.com`                         |

The Fleet API base URL for the region is also the `audience` parameter in
token exchange; it must match the region the customer's account is registered
in, otherwise Fleet API calls return `403`.

## 2. Scopes

The production Blueprint requests read-only vehicle access. Tesla requires
`openid` and `offline_access` for refresh tokens. The default request is

```
openid offline_access vehicle_device_data
```

Only deployments with **both** `TESLA_SEND_ITINERARY_ENABLED=true` and a
configured HTTPS command proxy request `vehicle_cmds` during linking.
[Tesla's command permission](https://developer.tesla.com/docs/fleet-api/authentication/overview#scopes)
covers more than navigation. Leave it disabled in the Tesla developer portal
for read-only deployments. Refresh requests are limited to the existing grant
and the deployment's allowed scopes. A missing scope in a token response
never establishes command permission.

**Existing grants.** EV Agent treats stored grants with extra permissions as
unlinked and refuses to use or refresh them. Deploying does not revoke them
at Tesla or erase the old encrypted row. Remove EV Agent under
[Tesla Account → Security → Third Party Apps](https://www.tesla.com/support/access-third-party-apps)
and reconnect from onboarding to replace the old grant. Never rely on a
refresh to remove a prior grant at Tesla.

### Virtual key pairing + command proxy

Virtual keys are required for command scopes (`vehicle_cmds`,
`vehicle_charging_cmds`). For "Send to Tesla", the vehicle must have this
application's virtual key installed and the backend must send commands through
Tesla's official vehicle-command proxy (or equivalent SDK integration) so
requests are signed before reaching the Fleet API.

Set `TESLA_COMMAND_PROXY_URL` to the HTTPS base URL of that proxy. The backend
calls:

```
POST {TESLA_COMMAND_PROXY_URL}/api/1/vehicles/{vin}/command/navigation_waypoints_request
```

with the Driver's fresh Fleet API access token and the ordered itinerary
waypoints. The proxy must be configured with the command private key matching
the public key registered for the deployment domain.

As of the current official `tesla/vehicle-command` proxy source, this exact
waypoint command is documented by Fleet API but is not implemented by the proxy
dispatcher. Keep `TESLA_SEND_ITINERARY_ENABLED=false` unless the deployment has
verified a proxy image, fork, or SDK path that can actually handle
`navigation_waypoints_request`. The UI and mutation both gate Send to Tesla on
that opt-in.

If `TESLA_COMMAND_PROXY_URL` is unset, read-only Tesla flows still work, but
`tesla.sendItinerary` refuses to send commands and surfaces
`missing_command_proxy` as a tRPC `PRECONDITION_FAILED` error. This is an
intentional deployment guard: no backend should try to send unsigned vehicle
commands directly to Fleet API.

## 3. Partner domain registration + public key

Every **deployment host** that serves OAuth (`OAUTH_BASE_URL`) must complete
Tesla’s partner flow or Fleet calls return **HTTP 412** (see §6). Do this in
order:

1. **Host the public key.** Set `TESLA_FLEET_PUBLIC_KEY_PEM` to the PEM-encoded
   EC public key (secp256r1 / prime256v1) that matches your Tesla developer
   application. The app serves it at
   `/.well-known/appspecific/com.tesla.3p.public-key.pem` (no redirect). Verify
   with:
   `curl -fsS "https://<your-host>/.well-known/appspecific/com.tesla.3p.public-key.pem" | head`
2. **Developer portal.** Ensure an `allowed_origin` on developer.tesla.com
   matches that same host (scheme + domain as Tesla documents for your app).
3. **Register the partner domain** (once per environment). From a machine with
   credentials in `.env`:
   `bun run tesla:register-partner`  
   (optional: `bun run tesla:register-partner -- app.example.com` if the
   hostname differs from `OAUTH_BASE_URL`). The script mints a partner token
   (`grant_type=client_credentials`, `audience=<fleet-api base URL>`) and calls
   `POST /api/1/partner_accounts` with `{ "domain": "<hostname>" }`. Tesla
   fetches the PEM over HTTPS to validate; localhost and `.local` hosts are
   rejected by the script because Tesla cannot validate them.
4. **Optional for commands only.** Run a Vehicle Command Proxy or equivalent
   SDK path with the private key matching the public key above, expose it behind
   HTTPS, and set `TESLA_COMMAND_PROXY_URL` to that HTTPS base URL. Enable
   `TESLA_SEND_ITINERARY_ENABLED=true` only after verifying support for
   `POST /api/1/vehicles/{vin}/command/navigation_waypoints_request`.
5. **For commands, pair the virtual key to each vehicle.** After the user has authorized the
   app with `vehicle_device_data` and `vehicle_cmds`, direct them to
   `https://tesla.com/_ak/<developer-domain>` in the Tesla mobile app. For a
   specific car, append `?vin=<VIN>` to the link. The app can render the link
   directly or as a QR code.
6. **User OAuth** can proceed after partner registration succeeds, but Send to
   Tesla only succeeds after both proxy configuration and vehicle key pairing
   are complete.

Implementation references: `src/server/integrations/tesla/fleet/partner.ts`,
`scripts/tesla/register-partner.ts`, and the route file
`src/routes/[.]well-known.appspecific.com[.]tesla[.]3p[.]public-key[.]pem.ts`.

## 4. Rate limits + caching strategy

From Tesla's [Best Practices](https://developer.tesla.com/docs/tesla-fleet-api/best-practices):

- Requests are billed per vehicle per day with per-endpoint ceilings. Sustained
  polling above a few requests-per-minute gets throttled to `429 Too Many
  Requests`.
- `vehicle_data` wakes sleeping vehicles; calling it naively drains the
  battery.

Our strategy:

- **On-demand only in the scaffold.** The tRPC `tesla.vehicles` query hits
  Fleet API each time the onboarding UI asks for it. We rely on the user
  only landing on the CONNECT step a handful of times per session.
- **No background poller yet.** A future iteration will move to Fleet
  Telemetry streaming, which is the cost-safe primitive Tesla recommends.
- **Cache in React Query.** The client query stays mounted for the duration
  of the CONNECT step with a short `staleTime` — we never fan out per-tab.
- **Never wake sleeping vehicles on behalf of the UI.** If a vehicle is
  `offline`, we fall back to the `/vehicles` list entry and render it with
  null telemetry rather than issuing a wake command.
- **Commands only on explicit click.** Sending navigation is one user-initiated
  command attempt. We do not auto-wake, poll for command completion, or retry
  failed command responses.

## 5. Refresh-token rotation

From the Third-Party Tokens doc:

> The refresh token is single use only and expires after 3 months. […] the
> most recently used refresh token is valid for up to 24 hours.

Our implementation (see `src/server/tesla/client.ts`):

1. Every Fleet API call first loads the encrypted row and decrypts the
   access token.
2. If `expires_at - now < 60s`, we use the decrypted refresh token to call
   `POST /oauth2/v3/token` with `grant_type=refresh_token` and re-encrypt
   both the new access + new refresh token atomically.
3. We always persist the rotated refresh token immediately — Tesla's 24h
   grace on the previous one is our safety net, not our contract.
4. The 3-month ceiling means we need a "re-connect" affordance in the
   dashboard; the scaffold already exposes `oauth.disconnect({ provider: 'tesla' })`.

## 6. Error cases

| Situation                            | What we surface                                              |
| ------------------------------------ | ------------------------------------------------------------ |
| User cancels consent                 | Redirect back with `?tesla=error&reason=access_denied`       |
| `state` missing / invalid / expired  | `?tesla=error&reason=invalid_state|state_mismatch`           |
| Cookie userId ≠ Clerk userId         | `?tesla=error&reason=user_mismatch` (prevents cookie pivot)  |
| `code` expired / reused              | `?tesla=error&reason=invalid_auth_code`                      |
| Refresh token rejected (`401`)       | tRPC `BAD_GATEWAY` + UI prompts user to reconnect             |
| Vehicle offline for `vehicle_data`   | Row falls back to null odometer / SoC (no wake command)      |
| User revokes in Tesla account        | Next refresh returns `invalid_grant` → we delete the row      |
| Fleet API **412** ([precondition](https://developer.tesla.com/docs/fleet-api/getting-started/conventions): unregistered partner / PEM URL) | tRPC `PRECONDITION_REQUIRED` + message to fix PEM + run `bun run tesla:register-partner` |
| Fleet API **421** (wrong region vs account) | Per Tesla: user/account not in this region — set `TESLA_REGION` to `na` or `eu` to match the account and token `audience`. |
| Fleet API 5xx                        | tRPC `BAD_GATEWAY`; React Query retries with backoff         |
| `TESLA_SEND_ITINERARY_ENABLED` unset / false | Send to Tesla CTA is disabled and `tesla.sendItinerary` returns tRPC `PRECONDITION_FAILED`; verify waypoint command support before opting in. |
| `TESLA_COMMAND_PROXY_URL` unset      | `tesla.sendItinerary` returns tRPC `PRECONDITION_FAILED` with `missing_command_proxy`; configure the HTTPS command proxy before enabling Send to Tesla. |
| `navigation_waypoints_request` missing virtual key / missing command scope / 401 / 403 | tRPC `PRECONDITION_FAILED`; user or operator must pair the virtual key, reconnect with `vehicle_cmds`, or fix proxy credentials. |
| `navigation_waypoints_request` vehicle rejection (`result: false`, offline, unsupported state, malformed waypoints) | tRPC `BAD_GATEWAY` with Tesla's reason; do not auto-retry without user action because the vehicle rejected the command. |
| Command proxy timeout / DNS / network / **502** / **503** / **504** | tRPC `BAD_GATEWAY`; one automatic retry is acceptable for transient infrastructure failures, then surface the error. |

Retry rule for commands: do **not** auto-retry 4xx validation/auth failures or
vehicle-level command rejections. A single retry is acceptable only when the
request did not receive a definitive vehicle rejection, such as command proxy
timeout, DNS/network failure, or proxy **502/503/504**.

## 7. Security considerations for token storage

Threats we care about:

1. Database compromise (cold storage / backup leak).
2. Application process memory dump.
3. Log aggregation accidentally ingesting a token.
4. Cross-user confusion via cookie pivot during OAuth callback.

Mitigations:

- **AES-256-GCM at rest.** `src/server/tesla/crypto.ts` encrypts both tokens
  with a 32-byte master key from `OAUTH_TOKEN_ENCRYPTION_KEY` (env). Each
  encryption generates a fresh 96-bit IV; the 128-bit GCM auth tag is stored
  alongside and verified on decrypt, so tampering with any of the three
  columns makes decryption throw rather than silently return garbage.
- **Separate storage columns.** Ciphertext, IV, and tag live in three
  dedicated `bytea` columns — not one concatenated blob — so PII scrubbers
  and index scanners don't accidentally wrap sensitive material.
- **Key isolation.** The master key never leaves the server process. The
  encryption helper derives a dedicated HMAC subkey for signing OAuth state
  cookies so cookie MACs can't be confused with token ciphertexts.
- **Rotation story.** Rotating the master key invalidates every stored row,
  so we require a "disconnect" + re-OAuth for affected users. The tRPC
  `oauth.disconnect({ provider: 'tesla' })` mutation supports this by deleting the row.
- **Never log raw tokens.** The OAuth helper throws typed `TeslaOAuthError`
  instances with only the upstream `error` code and `error_description`.
  Access / refresh tokens are never stringified into errors, console logs,
  or PR descriptions.
- **Clerk-bound cookie.** The signed `tesla_oauth_state` cookie carries the
  expected Clerk `userId`. The callback refuses to continue if that doesn't
  match the current session, even if the rest of the state signature is
  valid.
- **No client-side exposure.** Tokens only ever appear on the server; the
  tRPC router returns decoded payloads (odometer, SoC) — never the bearer
  token.

### Why AES-256-GCM (vs. pgcrypto / KMS envelope encryption)

For the scaffold we prioritise:

- **Deterministic dev setup.** A single env-var master key works on every
  developer laptop and in staging without additional infrastructure.
- **AEAD guarantees.** GCM gives us confidentiality + integrity in one pass,
  matching the threat model above.
- **Forward compatibility.** Moving to KMS envelope encryption later is a
  pure swap in `src/server/tesla/crypto.ts` because callers only see the
  `{ ciphertext, iv, tag }` shape.
