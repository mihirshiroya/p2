# EdgeFabric console

Use Node.js 22.12+ and run `npm ci` followed by `npm run dev`. The Vite development server proxies `/api` to `http://127.0.0.1:8090`. Set `EDGE_API_URL` to point it at another server. Use the administrator account created by the API on first startup. Sessions stay in memory, so reloads and token expiration require signing in again.

Run `npm test` for unit tests and `npm run build` for strict TypeScript checks and production assets. Serve `dist/` over HTTPS with `/api` reverse-proxied to the control plane. Disable proxy buffering for the telemetry stream.

Run `npm run test:e2e` against a **disposable** development API. Export matching `EF_ADMIN_PASSWORD` and `EF_DEVICE_TOKEN` before running. The test enrolls a device, posts telemetry and triggers an overheating alert. It starts Vite on port 15174 and uses system Chromium at `/usr/bin/chromium`, an explicit `CHROMIUM_PATH`, or the browser installed with `npx playwright install chromium`.

The console shows device-reported values. Benchmarks summarize recent telemetry windows and the playground estimates placement from telemetry. Neither runs a hardware inference workload.
