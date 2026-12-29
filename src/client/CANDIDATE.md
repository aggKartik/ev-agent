# Vite SPA

The browser app is a Vite client. Nest serves the REST API, health, Tesla PEM,
and OAuth routes.

## Run locally

Start Nest on port **3001**:

```bash
npm run db:migrate
npm run dev:api
```

In another terminal, start the Vite client on **3000**:

```bash
npm run dev
```

`npm run dev` keeps `strictPort` and host `127.0.0.1`. Vite proxies `/api`,
`/health`, and `/.well-known` to `http://127.0.0.1:3001`.
Open the Vite server on port 3000 using either loopback host.
`/client.html` redirects to `/`.

Tesla linking must start on the same browser host as `OAUTH_BASE_URL`.
Open the same host that `OAUTH_BASE_URL` uses before connecting Tesla. A connect started on `127.0.0.1` sets a host-only
state cookie that the `localhost` callback cannot read. Clerk authorized
parties still allow both local origins outside production.

Production `npm start` serves the built files in `dist-client` from Nest.
Local API default is port 3001. Production listens on `PORT`.

## Public env

- `VITE_CLERK_PUBLISHABLE_KEY` (the Vite config may copy the public
  `CLERK_PUBLISHABLE_KEY` into that build-time value; secret Clerk keys are
  never exposed to the browser)
- `VITE_MAPBOX_PUBLIC_TOKEN`
- `VITE_TEST_USER_EMAIL` remains development-only

## REST paths consumed

`/api/me`, `/api/me/vehicle`, `/api/me/vehicle-selection`,
`/api/oauth/providers`, `/api/me/connections/:provider`,
`/api/me/tesla/vehicles`, `/api/me/tesla/vehicle-location`,
`/api/me/tesla/vehicle-suggestion`, `/api/me/tesla/navigation-capabilities`,
`/api/me/tesla/navigation-requests`, `/api/planning-context`,
`/api/address-suggestions`, `/api/address-lookups`, `/api/plan-runs`.
`GET /api/me/vehicle` 404 maps to an empty vehicle on the client.
