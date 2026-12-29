# Candidate Vite SPA

This client is isolated from TanStack Start. Start keeps `vite.config.ts`,
`src/routes/**`, and the tRPC browser entry.

## Run

Nest candidate host listens on port **3001**. Start the candidate UI with:

```bash
bunx vite --config vite.client.config.ts --port 3000 --host 127.0.0.1
```

Open `client.html` through that Vite server. Do not replace the Start HTML
shell.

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
