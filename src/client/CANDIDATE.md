# Candidate Vite SPA

This client is isolated from TanStack Start. Start keeps `vite.config.ts`,
`src/routes/**`, and the tRPC browser entry.

## Run

Nest candidate host listens on port **3001**. The sample `.env` sets
`PORT=3000` for Start, so start Nest with an explicit port:

```bash
PORT=3001 bun --bun src/main.ts
```

Start the candidate UI on port **3000**:

```bash
bunx vite --config vite.client.config.ts
```

Open the Vite server on port 3000 using either loopback host.
`/client.html` redirects to `/`. Do not replace the Start HTML shell.

Tesla linking must start on the same browser host as `OAUTH_BASE_URL`.
Open the same host that `OAUTH_BASE_URL` uses before connecting Tesla. A connect started on `127.0.0.1` sets a host-only
state cookie that the `localhost` callback cannot read. Clerk authorized
parties still allow both local origins outside production.

## Proxy assumptions

`vite.client.config.ts` forwards these prefixes to `http://127.0.0.1:3001`:

- `/api`
- `/health`
- `/.well-known`

That covers REST under `/api`, Nest health, the Tesla partner PEM, and OAuth
connect/callback (`/api/oauth/:provider/connect` and `callback`). Production
Start/Nitro proxying is unchanged.

## Public env

- `VITE_CLERK_PUBLISHABLE_KEY` (the candidate Vite config may copy the public
  `CLERK_PUBLISHABLE_KEY` into that build-time value; secret Clerk keys are
  never exposed to the browser)
- `VITE_MAPBOX_PUBLIC_TOKEN`
- `VITE_TEST_USER_EMAIL` remains development-only

## REST paths consumed

P1 froze schemas. Paths match the Nest REST modules:
`/api/me`, `/api/me/vehicle`, `/api/me/vehicle-selection`,
`/api/oauth/providers`, `/api/me/connections/:provider`,
`/api/me/tesla/vehicles`, `/api/me/tesla/vehicle-location`,
`/api/me/tesla/vehicle-suggestion`, `/api/me/tesla/navigation-capabilities`,
`/api/me/tesla/navigation-requests`, `/api/planning-context`,
`/api/address-suggestions`, `/api/address-lookups`, `/api/plan-runs`.
`GET /api/me/vehicle` 404 maps to an empty vehicle on the client.
